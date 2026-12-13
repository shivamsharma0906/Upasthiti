# DBMS — Normalization, Functional Dependencies & ACID Transactions

**Institution:** Apex Institute of Technology (Kolkata)  
**Subject:** Database Management Systems (`CS502`)  
**Unit:** Unit 3 | **Semester:** 5th Semester  
**Prepared by:** Dr. Manish Biswas  
**Published:** 2026-08-14

---

## 1. Core Concepts & Formal Definitions

- **Functional Dependency ($X \to Y$):** Knowing attribute set $X$ uniquely determines attribute set $Y$ across all valid tuples.

- **Normal Forms:** 1NF forbids multi-valued cells; 2NF removes partial dependencies on composite keys; 3NF removes transitive dependencies ($X \to Y \to Z$); BCNF requires every non-trivial determinant to be a superkey.

- **ACID Properties:** Atomicity (all-or-nothing via WAL undo/redo), Consistency (integrity invariants), Isolation (conflict serializability & 2PL), Durability (non-volatile commit logs).

- **Conflict Serializability:** Verified via precedence graphs — a schedule is conflict-serializable iff its precedence graph is acyclic.

## 2. Worked Engineering Example

Consider applying core principles of **Database Management Systems** (CS502) on an engineering dataset or system trace. First verify boundary constraints and invariants from Unit 3. Next evaluate time/space tradeoffs or analytical precision, and document assumptions clearly before reporting empirical results.

## 3. Practice & Viva Review Questions

1. State the difference between 3NF and BCNF with a decomposition example.
2. Why can Strict Two-Phase Locking cause deadlocks, and how does timestamp ordering avoid them?
