# Data Structures & Algorithms (DSA) — Graphs, Trees & Dynamic Programming

Page 1

## 1. Graph Traversals & Shortest Paths
- **BFS (Breadth-First Search):** Explores graphs layer-by-layer using a FIFO queue in `O(V + E)` time; finds unweighted shortest paths.
- **DFS (Depth-First Search):** Uses recursion or an explicit stack in `O(V + E)` time; foundational for topological sorting, cycle detection, and strongly connected components (Tarjan / Kosaraju).
- **Dijkstra's Algorithm:** Finds single-source shortest paths on graphs with non-negative edge weights in `O((V + E) log V)` using a binary min-heap priority queue.

Page 2

## 2. Dynamic Programming & Balanced Search Trees
- **Dynamic Programming (DP):** Solves problems exhibiting **optimal substructure** and **overlapping subproblems** via top-down memoization or bottom-up tabulation (e.g., 0/1 Knapsack in `O(N * W)`, Longest Common Subsequence in `O(M * N)`).
- **AVL & Red-Black Trees:** Self-balancing Binary Search Trees guaranteeing worst-case `O(log N)` search, insertion, and deletion via rotations.
