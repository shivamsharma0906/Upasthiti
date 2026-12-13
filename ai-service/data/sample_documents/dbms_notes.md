# Database Management Systems (DBMS) — Transactions & Normalization

Page 1

## 1. ACID Properties of Transactions
A database transaction is a logical unit of work that must preserve consistency even under concurrency or system crashes. The **ACID properties** guarantee correctness:
- **Atomicity:** All operations in a transaction either commit together or roll back completely ("all or nothing"), enforced by write-ahead logging (WAL).
- **Consistency:** A valid transaction transitions the database from one valid integrity-constrained state to another.
- **Isolation:** Concurrent transactions execute without exposing dirty, non-repeatable, or phantom intermediate states to one another (implemented via Two-Phase Locking / MVCC).
- **Durability:** Once committed, transaction changes survive power loss or crashes via flushed redo logs.

Page 2

## 2. Relational Normalization (1NF to BCNF)
**Normalization** reduces update, insertion, and deletion anomalies by decomposing relations using functional dependencies:
- **1NF (First Normal Form):** Every attribute domain contains only atomic (indivisible) values; no repeating groups.
- **2NF:** Relation is in 1NF and every non-prime attribute is fully functionally dependent on the entire candidate key (eliminates partial dependencies).
- **3NF:** Relation is in 2NF and contains no transitive dependencies of non-prime attributes on candidate keys.
- **BCNF (Boyce-Codd Normal Form):** For every non-trivial functional dependency `X -> Y`, the determinant `X` must be a superkey.

Page 3

## 3. Indexing & Query Optimization
**B+ Trees** keep all data pointers in linked leaf nodes, delivering `O(log_b N)` search, efficient range scans, and balanced height for disk-backed tables. Hash indexing provides `O(1)` average point lookups for equality predicates but cannot efficiently answer range queries (`BETWEEN`, `>`).
