"""GraphRAG Knowledge Grounding & Principle of Schema Isolation (Sections 10-12)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import networkx as nx
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.agents.contracts import IsolatedSchemaContext
from app.core.ingestion import list_sqlite_tables, load_dataframe

_CONCEPT_ONTOLOGY: dict[str, list[str]] = {
    "Revenue & Sales": ["revenue", "sales", "amount", "total", "price", "order", "gmv"],
    "Profitability": ["profit", "margin", "cost", "ebitda", "net_income", "discount"],
    "Customer Retention / Churn": ["churn", "cancel", "cancellation", "inactive", "retention", "tenure", "status"],
    "Clinical / Readmission": ["readmission", "patient", "diagnosis", "length_of_stay", "discharge", "mortality"],
    "Student Performance": ["score", "grade", "marks", "attendance", "gpa", "dropout", "exam"],
    "Manufacturing & IoT": ["sensor", "temperature", "vibration", "pressure", "failure", "downtime", "defect"],
    "Geography": ["region", "country", "state", "city", "territory", "branch", "facility"],
    "Time Dimension": ["date", "time", "timestamp", "month", "year", "quarter", "created_at"],
}


def detect_domain_with_evidence(columns: list[str]) -> tuple[str, list[str]]:
    """Detect dataset domain using schema evidence across 9 supported domains."""
    joined = " ".join(c.lower() for c in columns)
    rules: list[tuple[str, list[str]]] = [
        ("sales_retail", ["revenue", "order", "sales", "product", "unit_price", "sku"]),
        ("finance", ["ledger", "cash_flow", "expense", "debit", "credit", "ebitda", "portfolio"]),
        ("healthcare", ["patient", "readmission", "diagnosis", "clinical", "vital", "los"]),
        ("education", ["student", "marks", "gpa", "attendance", "exam", "course", "dropout"]),
        ("manufacturing", ["sensor", "vibration", "temperature", "defect", "downtime", "machine", "bearing"]),
        ("hr", ["employee", "attrition", "salary", "tenure", "department", "headcount"]),
        ("marketing", ["campaign", "roas", "cac", "conversion", "click", "impression"]),
        ("logistics", ["shipment", "freight", "warehouse", "delivery", "transit", "carrier"]),
    ]
    best_domain = "general"
    best_hits: list[str] = []
    for domain, kws in rules:
        hits = [kw for kw in kws if kw in joined]
        if len(hits) > len(best_hits):
            best_hits = hits
            best_domain = domain
    return best_domain, best_hits


class SchemaKnowledgeGraph:
    """NetworkX Knowledge Graph + TF-IDF Vector Index for Schema Isolation."""

    def __init__(self) -> None:
        self.graph = nx.MultiDiGraph()
        self.node_texts: dict[str, str] = {}

    def build_from_paths(self, dataset_paths: list[Path]) -> None:
        self.graph.clear()
        self.node_texts.clear()

        table_columns: dict[str, set[str]] = {}
        table_pks: dict[str, list[str]] = {}

        # Register concepts
        for concept, kws in _CONCEPT_ONTOLOGY.items():
            cid = f"concept:{concept}"
            self.graph.add_node(cid, kind="BusinessConcept", label=concept, keywords=kws)
            self.node_texts[cid] = f"BusinessConcept {concept} {' '.join(kws)}"

        for path in dataset_paths:
            ds_id = f"dataset:{path.name}"
            self.graph.add_node(ds_id, kind="Dataset", label=path.name)
            self.node_texts[ds_id] = f"Dataset {path.name}"

            suffix = path.suffix.lower()
            tables = list_sqlite_tables(path) if suffix in {".sqlite", ".db", ".sqlite3"} else [path.stem]

            for tbl in tables:
                try:
                    df = load_dataframe(path, table_name=tbl if suffix in {".sqlite", ".db", ".sqlite3"} else None)
                except Exception:
                    continue

                tid = f"table:{path.name}:{tbl}"
                self.graph.add_node(tid, kind="Table", label=tbl, dataset=path.name, rows=len(df))
                self.graph.add_edge(ds_id, tid, relation="CONTAINS", confidence=1.0, verified=True)
                self.node_texts[tid] = f"Table {tbl} in {path.name} columns {' '.join(map(str, df.columns))}"

                cols_set: set[str] = set()
                pks: list[str] = []
                for col in df.columns:
                    col_str = str(col)
                    cols_set.add(col_str)
                    col_id = f"col:{path.name}:{tbl}:{col_str}"
                    dtype_str = str(df[col].dtype)
                    try:
                        is_unique_id = len(df) > 0 and df[col].nunique(dropna=True) == len(df) and col_str.lower().endswith("_id")
                    except TypeError:
                        is_unique_id = False
                    is_pk = (
                        col_str.lower() in {"id", f"{tbl.lower()}_id", "order_id", "patient_id", "student_id", "customer_id"}
                        or is_unique_id
                    )
                    if is_pk:
                        pks.append(col_str)

                    self.graph.add_node(
                        col_id,
                        kind="Column",
                        label=col_str,
                        dtype=dtype_str,
                        table=tbl,
                        dataset=path.name,
                        is_primary_key=is_pk,
                    )
                    self.graph.add_edge(tid, col_id, relation="CONTAINS", confidence=1.0, verified=True)
                    if is_pk:
                        self.graph.add_edge(tid, col_id, relation="PRIMARY_KEY", confidence=0.95, verified=True)

                    self.node_texts[col_id] = f"Column {col_str} type {dtype_str} table {tbl} dataset {path.name}"

                    # Link to Business Concepts
                    low = col_str.lower()
                    for concept, kws in _CONCEPT_ONTOLOGY.items():
                        if any(kw in low for kw in kws):
                            cid = f"concept:{concept}"
                            self.graph.add_edge(col_id, cid, relation="REPRESENTS", confidence=0.85, verified=False)

                table_columns[tid] = cols_set
                table_pks[tid] = pks

        # Infer cross-table foreign keys / join candidates
        tids = list(table_columns.keys())
        for i, t1 in enumerate(tids):
            for t2 in tids[i + 1 :]:
                shared_id_cols = [
                    c for c in (table_columns[t1] & table_columns[t2])
                    if c.lower().endswith("_id") or c.lower() == "id"
                ]
                for jc in shared_id_cols:
                    c1 = f"col:{t1.split(':', 1)[1]}:{jc}"
                    c2 = f"col:{t2.split(':', 1)[1]}:{jc}"
                    self.graph.add_edge(
                        c1,
                        c2,
                        relation="JOINS_WITH",
                        join_column=jc,
                        confidence=0.9,
                        verified=False,
                    )

    def retrieve_isolated_context(
        self,
        query: str,
        dataset_id: str,
        max_cols: int = 18,
    ) -> tuple[IsolatedSchemaContext, list[str]]:
        """Hybrid vector + 2-hop graph retrieval returning isolated schema context."""
        if not self.node_texts:
            return IsolatedSchemaContext(dataset_id=dataset_id), []

        node_ids = list(self.node_texts.keys())
        corpus = [self.node_texts[nid] for nid in node_ids]
        vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
        mat = vec.fit_transform(corpus + [query])
        sims = cosine_similarity(mat[-1:], mat[:-1]).flatten()

        top_indices = sims.argsort()[::-1][:8]
        seed_nodes = [node_ids[i] for i in top_indices if sims[i] > 0.0]

        # 2-hop traversal on undirected view for multi-hop discovery
        undir = self.graph.to_undirected()
        visited: set[str] = set(seed_nodes)
        for s in seed_nodes:
            if s in undir:
                lengths = nx.single_source_shortest_path_length(undir, s, cutoff=2)
                visited.update(lengths.keys())

        selected_cols: list[str] = []
        col_types: dict[str, str] = {}
        tables: set[str] = set()
        inferred_joins: list[dict[str, Any]] = []

        for nid, data in self.graph.nodes(data=True):
            if data.get("kind") == "Column" and data.get("dataset") == dataset_id:
                if nid in visited or len(selected_cols) < max_cols:
                    col_name = data["label"]
                    if col_name not in col_types:
                        selected_cols.append(col_name)
                        col_types[col_name] = data.get("dtype", "unknown")
                        tables.add(data.get("table", ""))

        for u, v, edata in self.graph.edges(data=True):
            if edata.get("relation") == "JOINS_WITH":
                inferred_joins.append(
                    {
                        "left": u,
                        "right": v,
                        "join_column": edata.get("join_column"),
                        "confidence": edata.get("confidence", 0.8),
                        "verified": edata.get("verified", False),
                    }
                )

        domain, _ = detect_domain_with_evidence(selected_cols)
        ctx = IsolatedSchemaContext(
            dataset_id=dataset_id,
            tables=sorted(t for t in tables if t),
            selected_columns=selected_cols[:max_cols],
            column_types=col_types,
            verified_joins=[],
            inferred_joins=inferred_joins,
            domain=domain,
        )
        return ctx, sorted(visited)[:20]

    def export_graph_json(self, highlight_nodes: list[str] | None = None) -> dict[str, Any]:
        hi = set(highlight_nodes or [])
        nodes = [
            {
                "id": nid,
                "kind": data.get("kind", "Entity"),
                "label": data.get("label", nid),
                "dataset": data.get("dataset"),
                "table": data.get("table"),
                "dtype": data.get("dtype"),
                "is_primary_key": data.get("is_primary_key", False),
                "highlighted": nid in hi,
            }
            for nid, data in self.graph.nodes(data=True)
        ]
        edges = [
            {
                "source": u,
                "target": v,
                "relation": edata.get("relation", "RELATED"),
                "confidence": edata.get("confidence", 1.0),
                "verified": edata.get("verified", True),
                "join_column": edata.get("join_column"),
            }
            for u, v, edata in self.graph.edges(data=True)
        ]
        return {"nodes": nodes, "edges": edges}


knowledge_graph = SchemaKnowledgeGraph()
