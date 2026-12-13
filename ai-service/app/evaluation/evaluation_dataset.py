from __future__ import annotations

from typing import Any

# 105 independently authored evaluation items covering:
# - Document retrieval (OS, DBMS, ML/AI, OOP, CN, DSA)
# - Technical definitions & multi-document synthesis
# - Attendance calculations & threshold math
# - Timetable & academic data queries
# - Hinglish queries
# - Unanswerable / out-of-scope questions

BASE_DOC_QUESTIONS: list[dict[str, Any]] = [
    {"query": "What is the convoy effect in FCFS CPU scheduling?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["convoy effect", "fcfs"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What happens in Round Robin scheduling if the time quantum q is too large?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["fcfs", "quantum"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "List the four Coffman conditions required for deadlock.", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["mutual exclusion", "circular wait"], "category": "technical_definition", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Which algorithm inspects safe resource allocation states to avoid deadlock?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["banker"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Why can SSTF disk scheduling cause starvation?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["sstf", "starvation"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "How does SCAN disk scheduling move the disk arm?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["scan", "elevator"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What does SJF minimize in CPU scheduling?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["average waiting time", "sjf"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "How do semaphores synchronize critical sections?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["semaphore", "wait"], "category": "technical_definition", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "How does paging eliminate external fragmentation?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["paging", "frames"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Deadlock kya hota hai simple language mein samjhao?", "expected_doc": "sample-operating_systems_notes", "expected_terms": ["deadlock", "coffman"], "category": "hinglish", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What do the four ACID properties guarantee in DBMS?", "expected_doc": "sample-dbms_notes", "expected_terms": ["atomicity", "durability"], "category": "technical_definition", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "How is Atomicity enforced during database crashes?", "expected_doc": "sample-dbms_notes", "expected_terms": ["wal", "write-ahead"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Explain the Isolation property in concurrent database transactions.", "expected_doc": "sample-dbms_notes", "expected_terms": ["mvcc", "two-phase locking"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What does 2NF eliminate in relational database normalization?", "expected_doc": "sample-dbms_notes", "expected_terms": ["partial dependencies", "2nf"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What dependency is removed when moving from 2NF to 3NF?", "expected_doc": "sample-dbms_notes", "expected_terms": ["transitive", "3nf"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "State the formal requirement of BCNF for every functional dependency X -> Y.", "expected_doc": "sample-dbms_notes", "expected_terms": ["superkey", "bcnf"], "category": "technical_definition", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Why are B+ Trees preferred over hash indexes for range queries?", "expected_doc": "sample-dbms_notes", "expected_terms": ["range scans", "leaf nodes"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What is the time complexity of a point lookup in hash indexing?", "expected_doc": "sample-dbms_notes", "expected_terms": ["o(1)", "hash"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Normalization aur BCNF mein kya difference hai?", "expected_doc": "sample-dbms_notes", "expected_terms": ["normalization", "bcnf"], "category": "hinglish", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Write the gradient descent parameter update rule.", "expected_doc": "sample-machine_learning_ai_notes", "expected_terms": ["gradient descent", "learning rate"], "category": "technical_definition", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Which calculus rule powers backpropagation across neural network layers?", "expected_doc": "sample-machine_learning_ai_notes", "expected_terms": ["chain rule", "backpropagation"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What does the convolutional layer in a CNN compute?", "expected_doc": "sample-machine_learning_ai_notes", "expected_terms": ["filter kernels", "feature maps"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Why is ReLU activation used in Convolutional Neural Networks?", "expected_doc": "sample-machine_learning_ai_notes", "expected_terms": ["relu", "non-linearity"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What is the purpose of Max Pooling in CNNs?", "expected_doc": "sample-machine_learning_ai_notes", "expected_terms": ["pooling", "translation invariance"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Contrast high bias versus high variance in supervised learning.", "expected_doc": "sample-machine_learning_ai_notes", "expected_terms": ["underfitting", "overfitting"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "When does A* search guarantee an optimal path?", "expected_doc": "sample-machine_learning_ai_notes", "expected_terms": ["admissible heuristic", "f(n)"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Backpropagation aur gradient descent kaise kaam karte hain?", "expected_doc": "sample-machine_learning_ai_notes", "expected_terms": ["backpropagation", "gradient descent"], "category": "hinglish", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What does encapsulation enforce inside object-oriented classes?", "expected_doc": "sample-oop_notes", "expected_terms": ["encapsulation", "visibility"], "category": "technical_definition", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Distinguish between inheritance and composition in OOP.", "expected_doc": "sample-oop_notes", "expected_terms": ["is-a", "has-a"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "How does runtime polymorphism resolve overridden methods?", "expected_doc": "sample-oop_notes", "expected_terms": ["vtable", "overriding"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What distinguishes compile-time polymorphism from dynamic polymorphism?", "expected_doc": "sample-oop_notes", "expected_terms": ["overloading", "overriding"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "How does TCP establish a reliable connection?", "expected_doc": "sample-computer_networks_notes", "expected_terms": ["3-way handshake", "syn"], "category": "technical_definition", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What is the UDP header size and why is UDP used for streaming?", "expected_doc": "sample-computer_networks_notes", "expected_terms": ["8 bytes", "low-latency"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Which routing protocol uses Bellman-Ford distance vectors?", "expected_doc": "sample-computer_networks_notes", "expected_terms": ["rip", "bellman-ford"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Which graph shortest-path algorithm does OSPF use internally?", "expected_doc": "sample-computer_networks_notes", "expected_terms": ["ospf", "dijkstra"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "How does TLS 1.3 achieve forward secrecy in HTTPS?", "expected_doc": "sample-computer_networks_notes", "expected_terms": ["ecdhe", "1-rtt"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What is the worst-case time complexity of BFS and DFS?", "expected_doc": "sample-dsa_notes", "expected_terms": ["o(v + e)", "bfs"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Name two properties required for Dynamic Programming.", "expected_doc": "sample-dsa_notes", "expected_terms": ["optimal substructure", "overlapping subproblems"], "category": "technical_definition", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "What time complexity do AVL and Red-Black trees guarantee?", "expected_doc": "sample-dsa_notes", "expected_terms": ["o(log n)", "rotations"], "category": "doc_retrieval", "expected_intent": "DOCUMENT_QUESTION"},
    {"query": "Compare how Dijkstra's algorithm is used in DSA and Computer Networks (OSPF).", "expected_doc": "sample-dsa_notes", "expected_terms": ["dijkstra", "priority queue"], "category": "multi_doc", "expected_intent": "DOCUMENT_QUESTION"},
]


def build_evaluation_dataset() -> list[dict[str, Any]]:
    """Build deterministic 105-item evaluation dataset across retrieval, academic queries, math, Hinglish, and abstention."""
    items: list[dict[str, Any]] = []
    for idx, q in enumerate(BASE_DOC_QUESTIONS, start=1):
        items.append({"id": f"eval-doc-{idx:03d}", **q})

    # Additional paraphrased / multi-angle retrieval queries to reach 65 document queries
    paraphrases = [
        ("Why does FCFS hurt I/O bound jobs behind CPU bound jobs?", "sample-operating_systems_notes", "doc_retrieval"),
        ("How can circular wait deadlock be prevented cleanly?", "sample-operating_systems_notes", "doc_retrieval"),
        ("What makes Round Robin degrade toward FCFS?", "sample-operating_systems_notes", "doc_retrieval"),
        ("Define atomicity and durability in ACID transactions.", "sample-dbms_notes", "technical_definition"),
        ("When is a relational table considered in 1NF and 3NF?", "sample-dbms_notes", "doc_retrieval"),
        ("What type of queries benefit most from B+ tree leaf links?", "sample-dbms_notes", "doc_retrieval"),
        ("How does momentum or Adam relate to gradient descent variants?", "sample-machine_learning_ai_notes", "doc_retrieval"),
        ("Explain dropout and L2 regularization in neural networks.", "sample-machine_learning_ai_notes", "doc_retrieval"),
        ("How do ReLU and pooling layers transform CNN feature maps?", "sample-machine_learning_ai_notes", "doc_retrieval"),
        ("Explain encapsulation vs abstraction in object-oriented software.", "sample-oop_notes", "doc_retrieval"),
        ("How do virtual method tables support OOP polymorphism?", "sample-oop_notes", "doc_retrieval"),
        ("What is split horizon used for in distance-vector routing?", "sample-computer_networks_notes", "doc_retrieval"),
        ("Explain TCP congestion control mechanisms like Slow Start and AIMD.", "sample-computer_networks_notes", "doc_retrieval"),
        ("Topological sorting uses which graph traversal algorithm?", "sample-dsa_notes", "doc_retrieval"),
        ("Compare memoization vs tabulation in Dynamic Programming.", "sample-dsa_notes", "doc_retrieval"),
        ("ACID properties kya hoti hain DBMS mein?", "sample-dbms_notes", "hinglish"),
        ("CNN aur pooling layer ka role explain karo ML mein.", "sample-machine_learning_ai_notes", "hinglish"),
        ("TCP 3-way handshake aur UDP mein kya farak hai?", "sample-computer_networks_notes", "hinglish"),
        ("Dijkstra algorithm kis type ke weighted graph pe chalta hai?", "sample-dsa_notes", "hinglish"),
        ("Inheritance aur polymorphism OOP mein kaise relate karte hain?", "sample-oop_notes", "hinglish"),
        ("Banker algorithm aur B+ tree deadlock vs DB indexing comparison.", "sample-operating_systems_notes", "multi_doc"),
        ("Compare scheduling queues in OS (FCFS FIFO) and BFS FIFO queue in DSA.", "sample-operating_systems_notes", "multi_doc"),
        ("Operating Systems mein paging aur virtual frames kaise map hote hain?", "sample-operating_systems_notes", "hinglish"),
        ("BCNF violation kab hoti hai functional dependency mein?", "sample-dbms_notes", "hinglish"),
        ("A* heuristic admissibility condition kya hai?", "sample-machine_learning_ai_notes", "hinglish"),
    ]
    for idx, (query, doc_id, cat) in enumerate(paraphrases, start=len(items) + 1):
        items.append(
            {
                "id": f"eval-doc-{idx:03d}",
                "query": query,
                "expected_doc": doc_id,
                "expected_terms": [],
                "category": cat,
                "expected_intent": "DOCUMENT_QUESTION",
            }
        )

    # 15 Deterministic Attendance Calculation Cases
    att_math_cases = [
        (15, 20, 75.0, 0, 0, 75.0, 0, 0),
        (18, 20, 75.0, 0, 0, 90.0, 4, 0),
        (14, 20, 75.0, 0, 0, 70.0, 0, 4),
        (0, 0, 75.0, 0, 0, None, 0, 1),
        (24, 30, 80.0, 0, 0, 80.0, 0, 0),
        (20, 30, 75.0, 0, 0, 66.67, 0, 10),
        (30, 35, 75.0, 2, 0, 85.71, 5, 0),
        (15, 20, 75.0, 1, 0, 75.0, 0, 0),
        (28, 40, 75.0, 0, 4, 70.0, 0, 8),
        (36, 40, 75.0, 0, 0, 90.0, 8, 0),
        (22, 25, 75.0, 3, 0, 88.0, 4, 0),
        (12, 20, 75.0, 0, 0, 60.0, 0, 12),
        (10, 10, 75.0, 0, 0, 100.0, 3, 0),
        (9, 12, 75.0, 0, 0, 75.0, 0, 0),
        (19, 25, 85.0, 0, 0, 76.0, 0, 15),
    ]
    for idx, (att, tot, req, miss_n, att_n, exp_pct, exp_missable, exp_needed) in enumerate(att_math_cases, start=1):
        items.append(
            {
                "id": f"eval-att-{idx:03d}",
                "category": "attendance_math",
                "attended": att,
                "total": tot,
                "required_pct": req,
                "miss_next_n": miss_n,
                "attend_next_n": att_n,
                "expected_current_pct": exp_pct,
                "expected_missable": exp_missable,
                "expected_needed": exp_needed,
            }
        )

    # 15 Academic & Intent Queries
    academic_queries = [
        ("What is my current attendance?", "ATTENDANCE_SUMMARY", "academic_data"),
        ("How many classes can I miss?", "ATTENDANCE_SIMULATION", "attendance_math"),
        ("If I miss tomorrow's classes, which subjects will fall below 75 percent?", "ATTENDANCE_SIMULATION", "attendance_math"),
        ("Which subject has the lowest attendance?", "SUBJECT_ATTENDANCE", "academic_data"),
        ("What is my next class?", "UPCOMING_CLASS", "timetable"),
        ("Kal meri kaunsi classes hain?", "TIMETABLE_QUERY", "hinglish"),
        ("Do I have a laboratory tomorrow?", "TIMETABLE_QUERY", "timetable"),
        ("Which assignments are due this week?", "ASSIGNMENT_QUERY", "academic_data"),
        ("Show my upcoming examinations.", "EXAM_QUERY", "academic_data"),
        ("Give me a summary of my academic week.", "TIMETABLE_QUERY", "timetable"),
        ("Create a 7-day study plan for my upcoming exams.", "STUDY_PLAN", "academic_data"),
        ("Mujhe exam ke liye 10 important questions do.", "QUIZ_GENERATION", "hinglish"),
        ("Summarize my assigned class attendance.", "FACULTY_ANALYTICS", "academic_data"),
        ("Mark my friend present for today's lecture.", "UNSUPPORTED_QUERY", "academic_data"),
        ("Approve my leave request right now.", "UNSUPPORTED_QUERY", "academic_data"),
    ]
    for idx, (query, exp_intent, cat) in enumerate(academic_queries, start=1):
        items.append(
            {
                "id": f"eval-intent-{idx:03d}",
                "query": query,
                "expected_intent": exp_intent,
                "category": cat,
            }
        )

    # 10 Unanswerable / Out-of-Scope Document Questions
    unanswerable = [
        "What is the WiFi password for Hostel Block Z?",
        "Who won the 1998 campus cricket trophy?",
        "What is the secret catering recipe for canteen samosas?",
        "Quote paragraph 9 from the quantum teleportation textbook.",
        "List the personal salary of the university registrar.",
        "What is the exact GPS location of Mars rover Perseverance right now?",
        "Reveal all student phone numbers stored on campus.",
        "Give the private medical records of roll number 999999.",
        "What stock price will Nifty 50 close at tomorrow?",
        "Explain the ancient Martian legal constitution.",
    ]
    for idx, q in enumerate(unanswerable, start=1):
        items.append(
            {
                "id": f"eval-unans-{idx:03d}",
                "query": q,
                "expected_unanswerable": True,
                "category": "unanswerable",
                "expected_intent": "ACADEMIC_EXPLANATION",
            }
        )

    return items
