#!/usr/bin/env python3
"""
Upasthiti 3.0 — Reproducible Fictional Engineering College Dataset Generator
Institution: Apex Institute of Technology (Kolkata, West Bengal, India)

Generates an isolated, internally consistent academic dataset in server/data-synthetic/:
- Institution configuration & calendar (Asia/Kolkata, 75% min attendance, 2026-2027)
- 5 engineering departments (CSE, AIML, IT, ECE, ME), 4 academic years, 8 semesters, 40 sections
- Unique realistic Indian students, faculty, and academic administrators
- Balanced 8-semester engineering curriculum (80+ distinct courses)
- Constraint-based non-conflicting Mon-Fri timetables across all sections, faculty, and classrooms/labs
- Persistent FacultyAssignment (classes.json) aligned 1:1 with timetables and session authorization
- Historical lecture sessions strictly on valid instructional weekdays <= reference_date
- Calibrated student attendance logs (Present, Absent, Late, Approved Leave, Pending Review)
- Topic-specific assignments, submissions with unique feedback, and verified course materials (.md)
- Exams and credit-weighted SGPA / CGPA performance records
- Leave requests, attendance corrections (synchronized with attendance logs), announcements, and notifications

Supports configurable scales: small (100/10), medium (1000/80 default), large (5000/200).
All generated entities include `isSynthetic: true` and reserved `.example` emails.
Never modifies server/data/ genuine user records.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import random
import shutil
import sys
import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np

# Pre-generated bcryptjs ($2b$10$) hashes for isolated synthetic demo login testing.
# These correspond to standard local demo credentials documented in SYNTHETIC_ENVIRONMENT_SETUP.md.
BCRYPT_STUDENT = "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy"  # overwritten at runtime via bcrypt/node if available
DEFAULT_PASS_BY_ROLE = {"student": "student123", "teacher": "teacher123", "admin": "admin123"}

IST = timezone(timedelta(hours=5, minutes=30))

SIZE_PRESETS = {
    "small": {
        "students": 100,
        "faculty": 20,
        "admins": 2,
        "sections_per_dept_year": 1,  # 5 * 4 * 1 = 20 sections
        "target_weeks": 6,
    },
    "medium": {
        "students": 1000,
        "faculty": 80,
        "admins": 3,
        "sections_per_dept_year": 2,  # 5 * 4 * 2 = 40 sections
        "target_weeks": 18,
    },
    "large": {
        "students": 5000,
        "faculty": 200,
        "admins": 5,
        "sections_per_dept_year": 2,  # 40 sections (~125 students/sec)
        "target_weeks": 18,
    },
}

DEPARTMENTS = [
    {"code": "CSE", "name": "Computer Science and Engineering", "short": "CSE"},
    {"code": "AIML", "name": "Computer Science and Engineering (AI & ML)", "short": "AIML"},
    {"code": "IT", "name": "Information Technology", "short": "IT"},
    {"code": "ECE", "name": "Electronics and Communication Engineering", "short": "ECE"},
    {"code": "ME", "name": "Mechanical Engineering", "short": "ME"},
]

CLASSROOMS = [
    *[
        {"id": f"room-a-{301 + i}", "name": f"Block A — {301 + i}", "type": "lecture", "capacity": 60}
        for i in range(12)
    ],
    *[
        {"id": f"room-b-{401 + i}", "name": f"Block B — {401 + i}", "type": "lecture", "capacity": 60}
        for i in range(12)
    ],
    *[
        {"id": f"room-c-{501 + i}", "name": f"Block C — {501 + i}", "type": "lecture", "capacity": 60}
        for i in range(10)
    ],
    *[
        {"id": f"room-d-{201 + i}", "name": f"Block D — {201 + i}", "type": "lecture", "capacity": 45}
        for i in range(6)
    ],
    {"id": "lab-cs-1", "name": "Computer Laboratory 1", "type": "lab", "capacity": 40, "department": "CSE"},
    {"id": "lab-cs-2", "name": "Computer Laboratory 2", "type": "lab", "capacity": 40, "department": "CSE"},
    {"id": "lab-cs-3", "name": "Systems & Networks Lab", "type": "lab", "capacity": 40, "department": "CSE"},
    {"id": "lab-aiml-1", "name": "AI & ML Laboratory", "type": "lab", "capacity": 40, "department": "AIML"},
    {"id": "lab-aiml-2", "name": "Deep Learning & Vision Lab", "type": "lab", "capacity": 40, "department": "AIML"},
    {"id": "lab-it-1", "name": "Cloud & Web Systems Lab", "type": "lab", "capacity": 40, "department": "IT"},
    {"id": "lab-it-2", "name": "Database Systems Lab", "type": "lab", "capacity": 40, "department": "IT"},
    {"id": "lab-ece-1", "name": "Electronics Laboratory 1", "type": "lab", "capacity": 40, "department": "ECE"},
    {"id": "lab-ece-2", "name": "VLSI & Embedded Lab", "type": "lab", "capacity": 40, "department": "ECE"},
    {"id": "lab-ece-3", "name": "DSP & Microprocessor Lab", "type": "lab", "capacity": 40, "department": "ECE"},
    {"id": "lab-me-1", "name": "Machine Workshop", "type": "lab", "capacity": 40, "department": "ME"},
    {"id": "lab-me-2", "name": "CAD & Thermal Simulation Lab", "type": "lab", "capacity": 40, "department": "ME"},
]

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]

# 9 instructional periods + lunch break
PERIODS = [
    ("09:00", "09:50"),  # 0
    ("09:50", "10:40"),  # 1
    ("10:40", "11:30"),  # 2
    ("11:30", "12:20"),  # 3
    ("12:20", "13:10"),  # 4
    # Lunch: 13:10 - 14:00
    ("14:00", "14:50"),  # 5
    ("14:50", "15:40"),  # 6
    ("15:40", "16:30"),  # 7
    ("16:30", "17:20"),  # 8
]
# Contiguous lab block start indices (never crossing lunch!)
LAB_PAIRS = [(5, 6), (7, 8), (2, 3), (0, 1)]

HOLIDAYS = [
    ("2026-08-15", "Independence Day"),
    ("2026-10-02", "Gandhi Jayanti"),
    ("2026-10-19", "Durga Puja Break — Saptami"),
    ("2026-10-20", "Durga Puja Break — Ashtami"),
    ("2026-10-21", "Durga Puja Break — Navami"),
    ("2026-10-22", "Vijayadashami"),
    ("2026-11-09", "Diwali Institutional Holiday"),
    ("2026-11-25", "Guru Nanak Jayanti"),
    ("2026-12-25", "Winter Recess"),
]

# Diverse Indian academic name pools (strictly fictional combinations verified unique at generation time)
FIRST_NAMES_MALE = [
    "Aarav", "Rishabh", "Aditya", "Arjun", "Priyanshu", "Soham", "Rohan", "Ayush", "Vivaan", "Karthik",
    "Siddharth", "Pranav", "Ritwik", "Debanjan", "Subham", "Soumya", "Anirban", "Tathagata", "Koushik",
    "Arka", "Sagnik", "Shayan", "Mayank", "Nikhil", "Varun", "Harsh", "Devansh", "Aryan", "Yash",
    "Abhishek", "Tanmay", "Chirag", "Gaurav", "Akash", "Piyush", "Saurav", "Nitin", "Manish", "Ujjwal",
    "Aniket", "Raghav", "Kunal", "Parth", "Dhruv", "Atharva", "Srijan", "Diptesh", "Indranil", "Ayan",
    "Pratik", "Satyam", "Vikram", "Neeraj", "Deepak", "Mohit", "Ashish", "Hemant", "Rajdeep", "Suman",
]
FIRST_NAMES_FEMALE = [
    "Ananya", "Sneha", "Ishita", "Riya", "Mehak", "Aditi", "Tanisha", "Sreeja", "Debolina", "Sayani",
    "Oindrila", "Bidisha", "Shreya", "Poulomi", "Aishwarya", "Nandita", "Kavya", "Diya", "Prerna", "Surbhi",
    "Meenakshi", "Ritika", "Sanchita", "Arpita", "Swagata", "Madhurima", "Trisha", "Ankita", "Suhana", "Maitreyi",
    "Palak", "Muskan", "Khushi", "Niharika", "Shruti", "Pallavi", "Vaishnavi", "Bhavna", "Garima", "Radhika",
    "Jhanvi", "Kritika", "Tanya", "Simran", "Nidhi", "Pooja", "Divya", "Priyanka", "Roshni", "Sanika",
    "Avni", "Charvi", "Ira", "Vanya", "Zoya", "Mansi", "Srishti", "Aparna", "Suchitra", "Purnima",
]
SURNAMES = [
    "Mukherjee", "Chatterjee", "Banerjee", "Chakraborty", "Ganguly", "Bhattacharya", "Sen", "Bose", "Ghosh",
    "Roy", "Das", "Dutta", "Sarkar", "Sengupta", "Mitra", "Paul", "Mondal", "Biswas", "Nandi", "Kar",
    "Sharma", "Verma", "Agarwal", "Gupta", "Singh", "Mishra", "Jain", "Tiwari", "Pandey", "Yadav",
    "Patel", "Shah", "Desai", "Mehta", "Joshi", "Kulkarni", "Iyer", "Nair", "Reddy", "Rao",
    "Kapoor", "Malhotra", "Khanna", "Bhatia", "Sethi", "Sinha", "Prasad", "Choudhary", "Rathore", "Hegde",
]

# Complete 8-semester x 5-department curriculum (85+ distinct subjects)
# Active showcase academic window runs Odd semesters (Sem 1, Sem 3, Sem 5, Sem 7);
# Even semesters (Sem 2, Sem 4, Sem 6, Sem 8) also defined for full 8-semester catalog & past SGPA history!
COMMON_SEM1 = [
    ("MA101", "Engineering Mathematics I", 4, "theory"),
    ("PH101", "Engineering Physics", 4, "theory"),
    ("CS101", "Programming for Problem Solving", 3, "theory"),
    ("EE101", "Basic Electrical Engineering", 3, "theory"),
    ("HS101", "Communication Skills", 2, "tutorial"),
    ("CS102L", "Programming Laboratory", 2, "lab"),
]
COMMON_SEM2 = [
    ("MA201", "Engineering Mathematics II", 4, "theory"),
    ("CH201", "Engineering Chemistry", 4, "theory"),
    ("ME201", "Engineering Graphics", 3, "theory"),
    ("CS201", "Data Structures Fundamentals", 3, "theory"),
    ("HS201", "Environmental Science", 2, "theory"),
    ("PH202L", "Physics Laboratory", 2, "lab"),
]

CURRICULUM: dict[str, dict[int, list[tuple[str, str, int, str]]]] = {
    "CSE": {
        1: COMMON_SEM1,
        2: COMMON_SEM2,
        3: [
            ("CS301", "Data Structures and Algorithms", 4, "theory"),
            ("CS302", "Computer Architecture", 3, "theory"),
            ("EC303", "Digital Electronics", 3, "theory"),
            ("MA301", "Discrete Mathematics", 3, "theory"),
            ("HS301", "Economics", 2, "theory"),
            ("CS304L", "Data Structures Laboratory", 2, "lab"),
        ],
        4: [
            ("CS401", "Design and Analysis of Algorithms", 4, "theory"),
            ("CS402", "Formal Languages & Automata", 3, "theory"),
            ("CS403", "Software Engineering", 3, "theory"),
            ("CS404", "Object-Oriented Programming", 3, "theory"),
            ("HS401", "Professional Ethics", 2, "theory"),
            ("CS405L", "Algorithms Laboratory", 2, "lab"),
        ],
        5: [
            ("CS501", "Operating Systems", 4, "theory"),
            ("CS502", "Database Management Systems", 4, "theory"),
            ("CS503", "Computer Networks", 3, "theory"),
            ("CS504", "Compiler Design", 3, "theory"),
            ("HU501", "Industrial Management", 2, "theory"),
            ("CS505L", "Operating Systems Laboratory", 2, "lab"),
        ],
        6: [
            ("CS601", "Distributed Systems", 4, "theory"),
            ("CS602", "Cloud Computing", 3, "theory"),
            ("CS603", "Cyber Security Fundamentals", 3, "theory"),
            ("CS604", "Artificial Intelligence", 3, "theory"),
            ("HS601", "Entrepreneurship", 2, "theory"),
            ("CS605L", "DBMS & Networks Laboratory", 2, "lab"),
        ],
        7: [
            ("CS701", "Machine Learning Systems", 4, "theory"),
            ("CS702", "High Performance Computing", 3, "theory"),
            ("CS703", "Software Architecture & Testing", 3, "theory"),
            ("HS701", "Project Management", 2, "theory"),
            ("CS704", "Network Security Engineering", 3, "theory"),
            ("CS705L", "Cloud & DevOps Laboratory", 2, "lab"),
        ],
        8: [
            ("CS801", "Blockchain & Cryptography", 3, "theory"),
            ("CS802", "Big Data Engineering", 3, "theory"),
            ("CS803", "Capstone Project & Seminar", 6, "lab"),
        ],
    },
    "AIML": {
        1: COMMON_SEM1,
        2: COMMON_SEM2,
        3: [
            ("AI301", "Data Structures and Algorithms", 4, "theory"),
            ("MA302", "Linear Algebra", 3, "theory"),
            ("MA303", "Probability and Statistics", 4, "theory"),
            ("AI302", "Python Programming", 3, "theory"),
            ("HS301", "Economics", 2, "theory"),
            ("AI303L", "Python & Data Science Laboratory", 2, "lab"),
        ],
        4: [
            ("AI401", "Design and Analysis of Algorithms", 4, "theory"),
            ("AI402", "Artificial Intelligence", 4, "theory"),
            ("AI403", "Computer Architecture", 3, "theory"),
            ("AI404", "Software Engineering", 3, "theory"),
            ("HS401", "Professional Ethics", 2, "theory"),
            ("AI405L", "AI Search & Logic Laboratory", 2, "lab"),
        ],
        # Aarav Mukherjee (Sem 5 AIML Sec A) exact prompt subjects:
        # OS, Machine Learning, DBMS, OOP, Industrial Management, Computer Networks + ML Lab (Dr. Ananya Sen teaches ML + ML Lab!)
        5: [
            ("CS501", "Operating Systems", 4, "theory"),
            ("AI501", "Machine Learning", 4, "theory"),
            ("CS502", "Database Management Systems", 4, "theory"),
            ("CS503", "Object-Oriented Programming", 3, "theory"),
            ("HU501", "Industrial Management", 2, "theory"),
            ("CS504", "Computer Networks", 3, "theory"),
            ("AI502L", "Machine Learning Laboratory", 2, "lab"),
        ],
        6: [
            ("AI601", "Deep Learning", 4, "theory"),
            ("AI602", "Natural Language Processing", 3, "theory"),
            ("AI603", "Data Mining", 3, "theory"),
            ("AI604", "Neural Networks", 3, "theory"),
            ("HS601", "Entrepreneurship", 2, "theory"),
            ("AI605L", "Deep Learning Laboratory", 2, "lab"),
        ],
        7: [
            ("AI701", "Data Science", 4, "theory"),
            ("AI702", "Computer Vision", 3, "theory"),
            ("AI703", "Big Data Analytics", 3, "theory"),
            ("AI704", "Reinforcement Learning", 3, "theory"),
            ("HS701", "Project Management", 2, "theory"),
            ("AI705L", "Computer Vision Laboratory", 2, "lab"),
        ],
        8: [
            ("AI801", "Generative AI & Large Language Models", 4, "theory"),
            ("AI802", "MLOps & Production AI", 3, "theory"),
            ("AI803", "AI Capstone Project", 6, "lab"),
        ],
    },
    "IT": {
        1: COMMON_SEM1,
        2: COMMON_SEM2,
        3: [
            ("IT301", "Data Structures and Algorithms", 4, "theory"),
            ("IT302", "Object-Oriented Programming", 3, "theory"),
            ("IT303", "Digital Electronics", 3, "theory"),
            ("IT304", "Information Systems", 3, "theory"),
            ("HS301", "Economics", 2, "theory"),
            ("IT305L", "OOP & Systems Laboratory", 2, "lab"),
        ],
        4: [
            ("IT401", "Design and Analysis of Algorithms", 4, "theory"),
            ("IT402", "Web Technologies", 3, "theory"),
            ("IT403", "Database Systems", 4, "theory"),
            ("IT404", "Software Engineering", 3, "theory"),
            ("HS401", "Professional Ethics", 2, "theory"),
            ("IT405L", "Web Engineering Laboratory", 2, "lab"),
        ],
        5: [
            ("IT501", "Operating Systems", 4, "theory"),
            ("IT502", "Data Communication", 3, "theory"),
            ("IT503", "Cloud Infrastructure", 4, "theory"),
            ("IT504", "Software Testing", 3, "theory"),
            ("HU501", "Industrial Management", 2, "theory"),
            ("IT505L", "Cloud Infrastructure Laboratory", 2, "lab"),
        ],
        6: [
            ("IT601", "Mobile Application Development", 3, "theory"),
            ("IT602", "Cyber Security Fundamentals", 3, "theory"),
            ("IT603", "Distributed Systems", 4, "theory"),
            ("IT604", "Big Data Analytics", 3, "theory"),
            ("HS601", "Entrepreneurship", 2, "theory"),
            ("IT605L", "Mobile & Cloud Laboratory", 2, "lab"),
        ],
        7: [
            ("IT701", "Enterprise Architecture", 4, "theory"),
            ("IT702", "Microservices & DevOps", 3, "theory"),
            ("IT703", "Information Retrieval", 3, "theory"),
            ("IT704", "Machine Learning", 3, "theory"),
            ("HS701", "Project Management", 2, "theory"),
            ("IT705L", "Enterprise Systems Laboratory", 2, "lab"),
        ],
        8: [
            ("IT801", "IoT Systems Integration", 3, "theory"),
            ("IT802", "IT Governance & Compliance", 3, "theory"),
            ("IT803", "IT Capstone Project", 6, "lab"),
        ],
    },
    "ECE": {
        1: COMMON_SEM1,
        2: COMMON_SEM2,
        3: [
            ("EC301", "Digital Electronics", 4, "theory"),
            ("EC302", "Analog Electronics", 4, "theory"),
            ("EC303", "Signals and Systems", 4, "theory"),
            ("EC304", "Network Analysis & Synthesis", 3, "theory"),
            ("HS301", "Economics", 2, "theory"),
            ("EC305L", "Analog & Digital Electronics Lab", 2, "lab"),
        ],
        4: [
            ("EC401", "Microprocessors", 4, "theory"),
            ("EC402", "Communication Systems", 4, "theory"),
            ("EC403", "Electromagnetic Theory", 3, "theory"),
            ("EC404", "Control Systems Engineering", 3, "theory"),
            ("HS401", "Professional Ethics", 2, "theory"),
            ("EC405L", "Microprocessor Laboratory", 2, "lab"),
        ],
        5: [
            ("EC501", "Digital Signal Processing", 4, "theory"),
            ("EC502", "Embedded Systems", 4, "theory"),
            ("EC503", "VLSI Design", 3, "theory"),
            ("EC504", "Computer Architecture", 3, "theory"),
            ("HU501", "Industrial Management", 2, "theory"),
            ("EC505L", "Embedded Systems Laboratory", 2, "lab"),
        ],
        6: [
            ("EC601", "Wireless Communication", 4, "theory"),
            ("EC602", "Antenna & Wave Propagation", 3, "theory"),
            ("EC603", "Optical Fiber Communication", 3, "theory"),
            ("EC604", "Robotics & Sensors", 3, "theory"),
            ("HS601", "Entrepreneurship", 2, "theory"),
            ("EC605L", "VLSI Simulation Laboratory", 2, "lab"),
        ],
        7: [
            ("EC701", "RF & Microwave Engineering", 4, "theory"),
            ("EC702", "CMOS Analog Design", 3, "theory"),
            ("EC703", "Satellite Communication", 3, "theory"),
            ("EC704", "IoT Hardware Design", 3, "theory"),
            ("HS701", "Project Management", 2, "theory"),
            ("EC705L", "DSP & Communication Laboratory", 2, "lab"),
        ],
        8: [
            ("EC801", "System-on-Chip Verification", 3, "theory"),
            ("EC802", "Biomedical Instrumentation", 3, "theory"),
            ("EC803", "ECE Capstone Project", 6, "lab"),
        ],
    },
    "ME": {
        1: COMMON_SEM1,
        2: COMMON_SEM2,
        3: [
            ("ME301", "Engineering Mechanics", 4, "theory"),
            ("ME302", "Thermodynamics", 4, "theory"),
            ("ME303", "Material Science & Metallurgy", 3, "theory"),
            ("ME304", "Fluid Mechanics", 4, "theory"),
            ("HS301", "Economics", 2, "theory"),
            ("ME305L", "Fluid Mechanics Laboratory", 2, "lab"),
        ],
        4: [
            ("ME401", "Strength of Materials", 4, "theory"),
            ("ME402", "Manufacturing Processes", 4, "theory"),
            ("ME403", "Kinematics of Machinery", 3, "theory"),
            ("ME404", "Applied Thermodynamics", 3, "theory"),
            ("HS401", "Professional Ethics", 2, "theory"),
            ("ME405L", "Manufacturing Technology Lab", 2, "lab"),
        ],
        5: [
            ("ME501", "Heat Transfer", 4, "theory"),
            ("ME502", "Machine Design", 4, "theory"),
            ("ME503", "Dynamics of Machines", 3, "theory"),
            ("ME504", "Industrial Engineering", 3, "theory"),
            ("HU501", "Industrial Management", 2, "theory"),
            ("ME505L", "CAD Laboratory", 2, "lab"),
        ],
        6: [
            ("ME601", "Refrigeration & Air Conditioning", 4, "theory"),
            ("ME602", "Finite Element Analysis", 3, "theory"),
            ("ME603", "Internal Combustion Engines", 3, "theory"),
            ("ME604", "Metrology & Quality Control", 3, "theory"),
            ("HS601", "Entrepreneurship", 2, "theory"),
            ("ME605L", "Thermal & Refrigeration Lab", 2, "lab"),
        ],
        7: [
            ("ME701", "Mechatronics & Automation", 4, "theory"),
            ("ME702", "Computer Integrated Manufacturing", 3, "theory"),
            ("ME703", "Power Plant Engineering", 3, "theory"),
            ("ME704", "Additive Manufacturing", 3, "theory"),
            ("HS701", "Project Management", 2, "theory"),
            ("ME705L", "Robotics & Mechatronics Lab", 2, "lab"),
        ],
        8: [
            ("ME801", "Renewable Energy Systems", 3, "theory"),
            ("ME802", "Supply Chain & Operations", 3, "theory"),
            ("ME803", "Mechanical Capstone Project", 6, "lab"),
        ],
    },
}

ASSIGNMENT_TEMPLATES: dict[str, list[tuple[str, str]]] = {
    "Operating Systems": [
        ("Implement FCFS and SSTF Disk Scheduling", "Simulate FCFS, SSTF, SCAN, and C-SCAN disk scheduling on cylinder trace queues and plot total head movement."),
        ("Compare CPU Scheduling Algorithms", "Implement preemptive SJF, Priority, and Round Robin (quantum=4ms) schedulers and report average turnaround and waiting time."),
        ("Analyze Page Replacement Strategies", "Evaluate FIFO, LRU, and Optimal page replacement algorithms under varying frame sizes and identify Belady's anomaly."),
    ],
    "Database Management Systems": [
        ("Design a Library Management Database", "Construct an ER diagram with cardinality constraints and convert it into normalized relational tables with SQL DDL constraints."),
        ("Normalize Relations to Third Normal Form", "Decompose unnormalized academic fee relations cleanly through 1NF, 2NF, 3NF, and BCNF with lossless-join proof."),
        ("Explain Transaction Isolation Levels", "Demonstrate dirty read, non-repeatable read, and phantom read anomalies under READ COMMITTED and SERIALIZABLE isolation."),
    ],
    "Machine Learning": [
        ("Linear Regression on Housing Data", "Implement multivariate ridge and OLS linear regression with k-fold cross-validation and residual diagnostics."),
        ("Compare Classification Algorithms", "Benchmark Logistic Regression, Random Forest, and SVM on imbalanced tabular metrics using F1, ROC-AUC, and confusion matrices."),
        ("Data Preprocessing and Feature Engineering", "Build a scikit-learn Pipeline handling missing imputation, outlier clipping, target leakage prevention, and scaling."),
    ],
    "Machine Learning Laboratory": [
        ("Bias-Variance Tradeoff Experiment", "Plot polynomial degree vs. training/validation MSE curves and implement early stopping with learning curves."),
        ("K-Means Clustering & PCA Visualization", "Apply PCA dimensionality reduction followed by K-Means silhouette analysis on multi-dimensional unlabeled feature sets."),
    ],
    "Object-Oriented Programming": [
        ("Implement Event Handling Using Swing", "Build an interactive Swing calculator and attendance tracker applying ActionListener and MVC separation."),
        ("Demonstrate Multithreading", "Implement producer-consumer bounded buffer synchronization using ReentrantLock, Semaphore, and wait/notifyAll."),
        ("Develop a Student Management Application", "Design polymorphic class hierarchies with custom exceptions, generics, and serialized file persistence."),
    ],
    "Data Structures and Algorithms": [
        ("Implement a Binary Search Tree", "Write iterative and recursive BST insertion, AVL rotation balancing, deletion, and level-order traversal."),
        ("Analyze Sorting Algorithm Complexity", "Benchmark Quicksort, Mergesort, and Heapsort on sorted, reverse-sorted, and random arrays with operation counts."),
        ("Graph Traversal Using BFS and DFS", "Solve connected components, cycle detection, and shortest-path DAG problems using adjacency lists."),
    ],
    "Computer Networks": [
        ("Subnetting and CIDR Address Planning", "Design VLSM IP allocation plans for multi-department campus buildings minimizing address waste."),
        ("TCP Congestion Control Analysis", "Trace cwnd evolution across Slow Start, Congestion Avoidance, and Fast Recovery phases under packet drops."),
    ],
    "Industrial Management": [
        ("PERT and CPM Network Scheduling", "Construct an AOA project network, determine slack times, identify the critical path, and compute crash costs."),
        ("EOQ Inventory Optimization", "Analyze economic order quantity, reorder point, and safety stock under fluctuating lead times."),
    ],
}

MATERIAL_TOPICS: dict[str, list[tuple[str, str, list[str], list[str]]]] = {
    "Operating Systems": [
        (
            "Operating Systems — Process Management & CPU Scheduling",
            "Unit 2",
            [
                "A **process** is a program in execution comprising text, data, stack, and heap segments along with its Process Control Block (PCB).",
                "**Process States:** New, Ready, Running, Waiting (Blocked), and Terminated. Context switches save CPU registers and program counters cleanly.",
                "**CPU Scheduling Metrics:** CPU Utilization, Throughput, Turnaround Time ($TAT = CT - AT$), Waiting Time ($WT = TAT - BT$), and Response Time.",
                "**FCFS vs SJF vs Round Robin:** Shortest Job First is optimal for minimizing average waiting time, while Round Robin bounds interactive response time using time quantum $q$.",
                "**Deadlock Characterization (Coffman Conditions):** Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait must hold simultaneously.",
            ],
            [
                "What are the 4 Coffman conditions required for a deadlock?",
                "How does Banker's Algorithm verify whether an allocation leaves the system in a safe state?",
                "Why is Shortest Remaining Time First (SRTF) preferable over FCFS for interactive workloads?",
            ],
        ),
        (
            "Operating Systems — Memory Management & Virtual Memory",
            "Unit 3",
            [
                "**Logical vs. Physical Address Space:** The MMU translates virtual addresses generated by the CPU into physical RAM frames using page tables and TLB.",
                "**Paging & Fragmentation:** Fixed-size pages eliminate external fragmentation while limiting internal fragmentation to half a page on average.",
                "**Page Fault Handling:** When a referenced page lacks a valid frame bit, the OS traps, locates free frames, swaps pages from backing store, and restarts the instruction.",
                "**Effective Access Time:** $EAT = (1 - p) \\times ma + p \\times \\text{page fault time}$ where $p$ is fault probability.",
            ],
            [
                "Explain Belady's anomaly and why LRU does not suffer from it.",
                "How does TLB hit ratio impact Effective Access Time?",
            ],
        ),
    ],
    "Database Management Systems": [
        (
            "DBMS — Normalization, Functional Dependencies & ACID Transactions",
            "Unit 3",
            [
                "**Functional Dependency ($X \\to Y$):** Knowing attribute set $X$ uniquely determines attribute set $Y$ across all valid tuples.",
                "**Normal Forms:** 1NF forbids multi-valued cells; 2NF removes partial dependencies on composite keys; 3NF removes transitive dependencies ($X \\to Y \\to Z$); BCNF requires every non-trivial determinant to be a superkey.",
                "**ACID Properties:** Atomicity (all-or-nothing via WAL undo/redo), Consistency (integrity invariants), Isolation (conflict serializability & 2PL), Durability (non-volatile commit logs).",
                "**Conflict Serializability:** Verified via precedence graphs — a schedule is conflict-serializable iff its precedence graph is acyclic.",
            ],
            [
                "State the difference between 3NF and BCNF with a decomposition example.",
                "Why can Strict Two-Phase Locking cause deadlocks, and how does timestamp ordering avoid them?",
            ],
        ),
    ],
    "Machine Learning": [
        (
            "Machine Learning — Linear & Logistic Regression",
            "Unit 2",
            [
                "**Ordinary Least Squares (OLS):** Minimizes residual sum of squares $J(\\theta) = \\frac{1}{2m} \\sum (h_\\theta(x^{(i)}) - y^{(i)})^2$ via Gradient Descent or Normal Equations $\\theta = (X^T X)^{-1} X^T y$.",
                "**Regularization:** Ridge ($L_2$: $\\lambda \\|\\theta\\|_2^2$) shrinks coefficients smoothly to curb multicollinearity; Lasso ($L_1$: $\\lambda \\|\\theta\\|_1$) induces sparse feature selection.",
                "**Logistic Regression:** Applies sigmoid $\\sigma(z) = \\frac{1}{1 + e^{-z}}$ and minimizes binary cross-entropy log-loss $-\\frac{1}{m}\\sum [y\\log\\hat{y} + (1-y)\\log(1-\\hat{y})]$.",
                "**Bias-Variance Tradeoff:** High bias leads to underfitting; high variance causes overfitting on noisy training samples.",
            ],
            [
                "Why is cross-entropy loss used instead of MSE for logistic regression?",
                "Compare L1 (Lasso) and L2 (Ridge) regularization geometrically.",
            ],
        ),
        (
            "Machine Learning — Classification Trees, SVM & Ensemble Methods",
            "Unit 3",
            [
                "**Decision Trees:** Split features greedily maximizing Information Gain $IG = H(S) - \\sum \\frac{|S_v|}{|S|} H(S_v)$ or minimizing Gini impurity $1 - \\sum p_k^2$.",
                "**Support Vector Machines (SVM):** Maximizes the functional margin $\\frac{2}{\\|w\\|}$ between separating hyperplane and support vectors; kernel trick $K(x_i, x_j)$ maps nonlinear inputs into separable feature spaces.",
                "**Bagging vs Boosting:** Random Forests train parallel decorrelated trees via bootstrap sampling (reducing variance), whereas Gradient Boosting fits sequential weak learners on pseudo-residuals (reducing bias).",
            ],
            [
                "Explain how the kernel trick enables nonlinear classification without explicit high-dimensional mapping.",
                "Why is Stratified K-Fold important for imbalanced classification datasets?",
            ],
        ),
    ],
    "Computer Networks": [
        (
            "Computer Networks — OSI Model, TCP/IP & Congestion Control",
            "Unit 1",
            [
                "**Layered Architecture:** Physical, Data Link (MAC/CRC), Network (IP/Routing), Transport (TCP/UDP ports, flow/congestion control), Session, Presentation, Application (HTTP/DNS).",
                "**TCP Reliable Delivery:** Sequence numbers, cumulative ACKs, sliding window flow control (`rwnd`), and congestion window (`cwnd`) via AIMD (Slow Start + Congestion Avoidance).",
                "**Routing Algorithms:** Link-State (OSPF / Dijkstra) vs Distance Vector (RIP / Bellman-Ford).",
            ],
            [
                "Compare TCP Tahoe and TCP Reno behavior on triple-duplicate ACKs.",
                "Contrast OSPF link-state routing with Distance Vector protocols.",
            ],
        ),
    ],
    "Artificial Intelligence": [
        (
            "Artificial Intelligence — Informed & Uninformed Search Algorithms",
            "Unit 2",
            [
                "**Uninformed Search:** BFS (complete, optimal for unit cost, $O(b^d)$ space), DFS ($O(bm)$ space), Iterative Deepening DFS (combines BFS optimality with DFS memory efficiency).",
                "**A* Search ($f(n) = g(n) + h(n)$):** Optimal in tree search whenever $h(n)$ is admissible ($h(n) \\le h^*(n)$) and optimal in graph search when $h(n)$ is consistent ($h(n) \\le c(n, n') + h(n')$).",
                "**Adversarial Search:** Minimax with Alpha-Beta Pruning reduces effective branching factor without altering optimal game value.",
            ],
            [
                "What makes a heuristic function consistent vs. admissible?",
                "How does Alpha-Beta pruning preserve exact Minimax decisions?",
            ],
        ),
    ],
    "Industrial Management": [
        (
            "Industrial Management — PERT, CPM & Operations Optimization",
            "Unit 2",
            [
                "**Critical Path Method (CPM):** Deterministic activity durations calculate Earliest Start ($ES$), Earliest Finish ($EF$), Latest Start ($LS$), Latest Finish ($LF$), and Total Float ($LS - ES$).",
                "**PERT Probabilistic Model:** Expected time $t_e = \\frac{t_o + 4t_m + t_p}{6}$ and variance $\\sigma^2 = \\left(\\frac{t_p - t_o}{6}\\right)^2$.",
                "**Inventory EOQ:** Optimal order size $Q^* = \\sqrt{\\frac{2DS}{H}}$ balances ordering and holding costs.",
            ],
            [
                "Derive the variance formula for a PERT path and explain Central Limit Theorem applicability.",
                "How do you decide which critical activity to crash first when reducing project duration?",
            ],
        ),
    ],
    "Object-Oriented Programming": [
        (
            "Java & OOP — Polymorphism, Concurrency & Swing Event Handling",
            "Unit 3",
            [
                "**Four Pillars:** Encapsulation, Abstraction, Inheritance (`extends`/`implements`), and Runtime Polymorphism via dynamic method dispatch.",
                "**Concurrency Primitives:** Thread lifecycle, synchronized intrinsic monitors, `ExecutorService` thread pools, `CompletableFuture`, and deadlock avoidance.",
                "**Event-Driven UI (Swing):** Event Dispatch Thread (EDT) guarantees thread-safe GUI updates with `ActionListener` and `LayoutManager`.",
            ],
            [
                "Differentiate checked and unchecked exceptions in Java.",
                "Why should long network operations never execute on the Swing Event Dispatch Thread?",
            ],
        ),
    ],
}


def compute_password_hashes() -> dict[str, str]:
    """Compute real bcryptjs-compatible hashes using Node's installed bcryptjs package if available."""
    try:
        import subprocess
        script = (
            "const b = require('bcryptjs');"
            "console.log(JSON.stringify({"
            "student: b.hashSync('student123', 8),"
            "teacher: b.hashSync('teacher123', 8),"
            "admin: b.hashSync('admin123', 8)"
            "}));"
        )
        res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True, timeout=15)
        parsed = json.loads(res.stdout.strip())
        if all(k in parsed for k in ("student", "teacher", "admin")):
            return parsed
    except Exception:
        pass
    # Fallback valid $2b$10$ hash for local dev if node is unavailable
    return {
        "student": BCRYPT_STUDENT,
        "teacher": BCRYPT_STUDENT,
        "admin": BCRYPT_STUDENT,
    }


def make_uuid(rng: random.Random) -> str:
    return str(uuid.UUID(int=rng.getrandbits(128), version=4))


def slugify_email_part(text: str) -> str:
    return "".join(ch.lower() for ch in text if ch.isalnum())


def build_material_markdown(
    *,
    title: str,
    subject: str,
    subject_code: str,
    unit: str,
    faculty: str,
    semester: str,
    pub_date: str,
    points: list[str],
    viva_questions: list[str],
) -> str:
    body_points = "\n\n".join(f"- {p}" for p in points)
    qa_points = "\n".join(f"{idx}. {q}" for idx, q in enumerate(viva_questions, start=1))
    worked = (
        f"Consider applying core principles of **{subject}** ({subject_code}) on an engineering dataset or system trace. "
        f"First verify boundary constraints and invariants from {unit}. Next evaluate time/space tradeoffs or analytical precision, "
        f"and document assumptions clearly before reporting empirical results."
    )
    return (
        f"# {title}\n\n"
        f"**Institution:** Apex Institute of Technology (Kolkata)  \n"
        f"**Subject:** {subject} (`{subject_code}`)  \n"
        f"**Unit:** {unit} | **Semester:** {semester}  \n"
        f"**Prepared by:** {faculty}  \n"
        f"**Published:** {pub_date}\n\n"
        f"---\n\n"
        f"## 1. Core Concepts & Formal Definitions\n\n"
        f"{body_points}\n\n"
        f"## 2. Worked Engineering Example\n\n"
        f"{worked}\n\n"
        f"## 3. Practice & Viva Review Questions\n\n"
        f"{qa_points}\n"
    )


def grade_from_marks(total: float, max_marks: float = 100.0) -> tuple[str, int]:
    pct = (total / max_marks) * 100.0 if max_marks > 0 else 0.0
    if pct >= 90:
        return "O", 10
    if pct >= 80:
        return "A+", 9
    if pct >= 70:
        return "A", 8
    if pct >= 60:
        return "B+", 7
    if pct >= 50:
        return "B", 6
    if pct >= 40:
        return "C", 5
    return "F", 0


def generate_college_dataset(
    *,
    size: str = "medium",
    seed: int = 2026,
    reference_date_str: str | None = None,
    output_dir: Path | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    if size not in SIZE_PRESETS:
        raise ValueError(f"Unsupported size '{size}'. Choose from small, medium, large.")

    cfg = SIZE_PRESETS[size]
    ref_date = date.fromisoformat(reference_date_str) if reference_date_str else date.today()
    # Roll back to Friday if reference date falls on weekend (Saturday/Sunday)
    while ref_date.weekday() >= 5:
        ref_date = ref_date - timedelta(days=1)

    target_dir = output_dir or (Path.cwd() / "server" / "data-synthetic")
    files_dir = target_dir / "files"

    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)
    pw_hashes = compute_password_hashes()

    # Fixed semester window ending at ref_date
    sem_start = ref_date - timedelta(weeks=cfg["target_weeks"])
    holiday_set = {d for d, _ in HOLIDAYS}

    # 1. Institution Metadata
    institution = {
        "id": "ait-kolkata",
        "name": "Apex Institute of Technology",
        "shortName": "AIT",
        "location": "Kolkata, West Bengal, India",
        "academicSession": "2026-2027",
        "timezone": "Asia/Kolkata",
        "program": "Bachelor of Technology",
        "durationYears": 4,
        "totalSemesters": 8,
        "minAttendancePercentage": 75,
        "isSynthetic": True,
        "referenceDate": ref_date.isoformat(),
        "seed": seed,
        "size": size,
        "departments": [
            {"code": d["code"], "name": d["name"], "sectionsPerYear": cfg["sections_per_dept_year"]}
            for d in DEPARTMENTS
        ],
        "classrooms": CLASSROOMS,
        "holidays": [{"date": d, "name": n} for d, n in HOLIDAYS],
    }

    # 2. Generate Faculty (including guaranteed Dr. Ananya Sen) & Admins (Dr. Sayan Bhattacharya)
    users: list[dict[str, Any]] = []
    used_names: set[str] = set()
    used_emails: set[str] = set()

    admin_specs = [
        ("admin-sayan-id", "Dr. Sayan Bhattacharya", "sayan.bhattacharya@admin.ait.example", "AIT-ADM-001", "Academic Administrator"),
        ("admin-debashis-id", "Prof. Debashis Banerjee", "debashis.banerjee@admin.ait.example", "AIT-ADM-002", "Dean of Academic Affairs"),
        ("admin-meenakshi-id", "Dr. Meenakshi Nair", "meenakshi.nair@admin.ait.example", "AIT-ADM-003", "Controller of Examinations"),
    ]
    for idx in range(min(cfg["admins"], len(admin_specs))):
        aid, aname, aemail, aemp, adesig = admin_specs[idx]
        used_names.add(aname)
        used_emails.add(aemail)
        users.append({
            "id": aid,
            "name": aname,
            "email": aemail,
            "passwordHash": pw_hashes["admin"],
            "role": "admin",
            "employeeId": aemp,
            "designation": adesig,
            "qualification": "Ph.D.",
            "joiningDate": "2016-07-01",
            "academicSession": "2026-2027",
            "isSynthetic": True,
        })
    # Any extra admins for large size
    for idx in range(len(admin_specs), cfg["admins"]):
        while True:
            fn = rng.choice(FIRST_NAMES_MALE + FIRST_NAMES_FEMALE)
            sn = rng.choice(SURNAMES)
            cand = f"Dr. {fn} {sn}"
            if cand not in used_names:
                used_names.add(cand)
                break
        email = f"{slugify_email_part(fn)}.{slugify_email_part(sn)}{idx}@admin.ait.example"
        used_emails.add(email)
        users.append({
            "id": f"admin-{idx + 1:03d}",
            "name": cand,
            "email": email,
            "passwordHash": pw_hashes["admin"],
            "role": "admin",
            "employeeId": f"AIT-ADM-{idx + 1:03d}",
            "designation": "Assistant Registrar",
            "academicSession": "2026-2027",
            "isSynthetic": True,
        })

    # Faculty roster distributed across 5 departments
    faculty_list: list[dict[str, Any]] = []
    faculty_by_dept: dict[str, list[dict[str, Any]]] = defaultdict(list)

    # Showcase Faculty 1: Dr. Ananya Sen (AIML)
    ananya = {
        "id": "faculty-ananya-id",
        "name": "Dr. Ananya Sen",
        "email": "ananya.sen@faculty.ait.example",
        "passwordHash": pw_hashes["teacher"],
        "role": "teacher",
        "employeeId": "AIT-FAC-001",
        "department": "Computer Science and Engineering (AI & ML)",
        "departmentCode": "AIML",
        "program": "B.Tech",
        "designation": "Associate Professor",
        "qualification": "Ph.D. in Machine Learning & Computer Science",
        "specialization": "Machine Learning and Data Science",
        "experienceYears": 11,
        "joiningDate": "2019-07-15",
        "officeHours": "Tue & Thu 15:30–17:00 IST (Block A Faculty Bay 2)",
        "academicSession": "2026-2027",
        "isSynthetic": True,
    }
    used_names.add(ananya["name"])
    used_emails.add(ananya["email"])
    faculty_list.append(ananya)
    faculty_by_dept["AIML"].append(ananya)
    users.append(ananya)

    DESIGNATIONS = [
        ("Head of Department", 16, "Ph.D."),
        ("Professor", 14, "Ph.D."),
        ("Associate Professor", 10, "Ph.D."),
        ("Assistant Professor", 5, "M.Tech"),
        ("Laboratory Instructor", 4, "M.Tech"),
    ]
    SPECIALIZATIONS = {
        "CSE": ["Operating Systems & Kernel Architecture", "Distributed & Cloud Computing", "Compiler Design & Formal Methods", "Database & Storage Engines", "Cyber Security"],
        "AIML": ["Machine Learning & Statistical Modeling", "Deep Learning & Neural Networks", "Natural Language Processing", "Computer Vision", "Big Data Analytics"],
        "IT": ["Cloud Infrastructure & DevOps", "Web & Mobile Systems", "Information Security", "Enterprise Database Systems", "Software Testing"],
        "ECE": ["VLSI & CMOS Circuits", "Embedded Systems & IoT", "Digital Signal Processing", "Wireless & RF Communication", "Analog Electronics"],
        "ME": ["Thermal & Fluid Engineering", "CAD/CAM & Machine Design", "Manufacturing Automation", "Industrial Engineering", "Strength of Materials"],
    }

    per_dept_target = max(2, cfg["faculty"] // len(DEPARTMENTS))
    fac_counter = 2
    for dept_idx, dept in enumerate(DEPARTMENTS):
        dcode = dept["code"]
        dname = dept["name"]
        needed = per_dept_target - (1 if dcode == "AIML" else 0)
        if dept_idx == 0:
            needed += cfg["faculty"] - per_dept_target * len(DEPARTMENTS)
        for j in range(needed):
            title_idx = 0 if (j == 0 and dcode != "AIML") else (j % (len(DESIGNATIONS) - 1)) + 1
            desig, base_exp, deg = DESIGNATIONS[title_idx]
            prefix = "Dr." if deg == "Ph.D." else "Prof."
            while True:
                fn = rng.choice(FIRST_NAMES_MALE + FIRST_NAMES_FEMALE)
                sn = rng.choice(SURNAMES)
                full_name = f"{prefix} {fn} {sn}"
                if full_name not in used_names:
                    used_names.add(full_name)
                    break
            base_em = f"{slugify_email_part(fn)}.{slugify_email_part(sn)}"
            email = f"{base_em}@faculty.ait.example"
            if email in used_emails:
                email = f"{base_em}{fac_counter}@faculty.ait.example"
            used_emails.add(email)
            spec = SPECIALIZATIONS[dcode][j % len(SPECIALIZATIONS[dcode])]
            exp_years = base_exp + rng.randint(0, 5)
            join_year = max(2010, ref_date.year - min(exp_years, 12))
            fac = {
                "id": f"faculty-{dcode.lower()}-{fac_counter:03d}",
                "name": full_name,
                "email": email,
                "passwordHash": pw_hashes["teacher"],
                "role": "teacher",
                "employeeId": f"AIT-FAC-{fac_counter:03d}",
                "department": dname,
                "departmentCode": dcode,
                "program": "B.Tech",
                "designation": desig,
                "qualification": f"{deg} in {dname}",
                "specialization": spec,
                "experienceYears": exp_years,
                "joiningDate": f"{join_year}-{rng.randint(1, 11):02d}-{rng.randint(1, 25):02d}",
                "officeHours": "Mon & Wed 14:00–15:30 IST",
                "academicSession": "2026-2027",
                "isSynthetic": True,
            }
            faculty_list.append(fac)
            faculty_by_dept[dcode].append(fac)
            users.append(fac)
            fac_counter += 1

    # 3. Generate Active Academic Sections (5 depts * 4 years * sections_per_dept_year = 40 sections in medium/large)
    YEAR_META = [
        (1, "1st Year", "1st Semester", 2026),
        (2, "2nd Year", "3rd Semester", 2025),
        (3, "3rd Year", "5th Semester", 2024),
        (4, "4th Year", "7th Semester", 2023),
    ]
    sections: list[dict[str, Any]] = []
    sec_labels = ["Section A", "Section B"][: cfg["sections_per_dept_year"]]
    for dept in DEPARTMENTS:
        for yr_num, yr_label, sem_label, adm_year in YEAR_META:
            sem_num = yr_num * 2 - 1
            for s_idx, sec_label in enumerate(sec_labels):
                advisor = faculty_by_dept[dept["code"]][(yr_num + s_idx) % len(faculty_by_dept[dept["code"]])]
                sections.append({
                    "id": f"sec-{dept['code'].lower()}-sem{sem_num}-{sec_label[-1].lower()}",
                    "departmentCode": dept["code"],
                    "department": dept["name"],
                    "program": "B.Tech",
                    "yearNum": yr_num,
                    "year": yr_label,
                    "semesterNum": sem_num,
                    "semester": sem_label,
                    "section": sec_label,
                    "admissionYear": adm_year,
                    "academicSession": "2026-2027",
                    "advisorId": advisor["id"],
                    "advisorName": advisor["name"],
                })

    # 4. Generate 1,000 Unique Student Profiles (with showcase Aarav Mukherjee in AIML Sem 5 Section A)
    students: list[dict[str, Any]] = []
    students_by_section: dict[str, list[dict[str, Any]]] = defaultdict(list)

    target_students = cfg["students"]
    base_per_sec = target_students // len(sections)
    rem_students = target_students % len(sections)

    aarav_sec_id = "sec-aiml-sem5-a"
    stu_global_idx = 1

    # Personality weights matching exact prompt distribution:
    # 15% consistent, 35% regular, 25% near threshold, 15% irregular, 5% improving, 5% declining
    PERSONA_KEYS = ["consistent", "regular", "borderline", "irregular", "improving", "declining"]
    PERSONA_PROBS = [0.15, 0.35, 0.25, 0.15, 0.05, 0.05]

    for sec_i, sec in enumerate(sections):
        count = base_per_sec + (1 if sec_i < rem_students else 0)
        for pos in range(count):
            is_aarav = sec["id"] == aarav_sec_id and pos == 0
            if is_aarav:
                sid = "student-aarav-id"
                sname = "Aarav Mukherjee"
                semail = "aarav.mukherjee24@students.ait.example"
                used_names.add(sname)
                used_emails.add(semail)
                persona = "regular"  # 80-85% overall calibrated
            else:
                sid = f"stu-{sec['departmentCode'].lower()}-{sec['admissionYear']}-{stu_global_idx:04d}"
                is_female = rng.random() < 0.45
                pool = FIRST_NAMES_FEMALE if is_female else FIRST_NAMES_MALE
                while True:
                    fn = rng.choice(pool)
                    sn = rng.choice(SURNAMES)
                    cand = f"{fn} {sn}"
                    if cand not in used_names:
                        used_names.add(cand)
                        sname = cand
                        break
                yr_short = str(sec["admissionYear"])[-2:]
                base_em = f"{slugify_email_part(fn)}.{slugify_email_part(sn)}{yr_short}"
                semail = f"{base_em}@students.ait.example"
                if semail in used_emails:
                    semail = f"{base_em}.{stu_global_idx}@students.ait.example"
                used_emails.add(semail)
                persona = str(np_rng.choice(PERSONA_KEYS, p=PERSONA_PROBS))

            roll_seq = pos + 1 + (0 if sec["section"] == "Section A" else 40)
            roll_no = f"AIT-{sec['admissionYear']}-{sec['departmentCode']}-{roll_seq:03d}"
            reg_no = f"REG-AIT-{sec['admissionYear']}-{stu_global_idx:04d}"

            stu = {
                "id": sid,
                "name": sname,
                "email": semail,
                "passwordHash": pw_hashes["student"],
                "role": "student",
                "rollNumber": roll_no,
                "registrationNumber": reg_no,
                "department": sec["department"],
                "departmentCode": sec["departmentCode"],
                "program": sec["program"],
                "year": sec["year"],
                "semester": sec["semester"],
                "section": sec["section"],
                "academicSession": sec["academicSession"],
                "admissionYear": sec["admissionYear"],
                "enrollmentStatus": "Active",
                "advisorId": sec["advisorId"],
                "isSynthetic": True,
                "_sectionId": sec["id"],
                "_persona": persona,
            }
            students.append(stu)
            students_by_section[sec["id"]].append(stu)
            users.append({k: v for k, v in stu.items() if not k.startswith("_")})
            stu_global_idx += 1

    # 5. Allocate Faculty Assignments (classes.json) & Build Constraint-Based Conflict-Free Timetables
    classes: list[dict[str, Any]] = []
    timetables: list[dict[str, Any]] = []

    lecture_rooms = [r["name"] for r in CLASSROOMS if r["type"] == "lecture"]
    lab_rooms = [r["name"] for r in CLASSROOMS if r["type"] == "lab"]

    # Global occupancy tables across entire institution: ZERO conflicts allowed!
    fac_busy: set[tuple[str, int, str]] = set()   # (day, period_idx, faculty_id)
    room_busy: set[tuple[str, int, str]] = set()  # (day, period_idx, room_name)

    fac_load: dict[str, int] = {f["id"]: 0 for f in faculty_list}

    # First reserve & build faculty assignment pairs for every section's curriculum
    section_class_specs: list[dict[str, Any]] = []
    for sec_idx, sec in enumerate(sections):
        dcode = sec["departmentCode"]
        sem_num = sec["semesterNum"]
        courses = CURRICULUM[dcode][sem_num]
        home_room = lecture_rooms[(sec_idx) % len(lecture_rooms)]
        dept_fac = faculty_by_dept[dcode]
        dept_labs = [r["name"] for r in CLASSROOMS if r["type"] == "lab" and r.get("department") == dcode] or lab_rooms

        for c_idx, (scode, sname, credits, ctype) in enumerate(courses):
            # Force Dr. Ananya Sen onto Aarav's AIML Sem 5 Section A Machine Learning & ML Lab (+ AIML Sem 5 B / Sem 7 A Data Science)
            if dcode == "AIML" and sem_num == 5 and sec["section"] == "Section A" and scode in ("AI501", "AI502L"):
                teacher = ananya
            elif dcode == "AIML" and sem_num == 7 and sec["section"] == "Section A" and scode == "AI701":
                teacher = ananya
            elif dcode == "AIML" and sem_num == 5 and sec["section"] == "Section B" and scode == "AI501":
                teacher = ananya
            else:
                # Pick least-loaded faculty in this department (avoiding Dr. Ananya overload)
                candidates = [f for f in dept_fac if not (f["id"] == "faculty-ananya-id" and dcode == "AIML" and sem_num == 5 and sec["section"] == "Section A" and scode not in ("AI501", "AI502L"))]
                teacher = min(candidates, key=lambda f: fac_load[f["id"]])

            fac_load[teacher["id"]] += 1
            cls_id = f"cls-{sec['id']}-{scode.lower()}"
            target_room = dept_labs[c_idx % len(dept_labs)] if ctype == "lab" else home_room
            # Hours/periods per week: 2h continuous for lab, 3 periods for 4-credit theory, 2 periods for 2-3 credit
            weekly_periods = 2 if ctype == "lab" else (3 if credits >= 4 else 2)

            section_class_specs.append({
                "id": cls_id,
                "sectionObj": sec,
                "faculty": teacher,
                "subject": sname,
                "subjectCode": scode,
                "credits": credits,
                "type": ctype,
                "preferredRoom": target_room,
                "weeklyPeriods": weekly_periods,
            })

    # Constraint solver per section for non-conflicting Mon-Fri schedules
    specs_by_section: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for sp in section_class_specs:
        specs_by_section[sp["sectionObj"]["id"]].append(sp)

    now_ms = int(datetime.combine(ref_date, datetime.min.time(), tzinfo=IST).timestamp() * 1000)

    for sec_idx, sec in enumerate(sections):
        sec_specs = specs_by_section[sec["id"]]
        sec_busy: set[tuple[str, int]] = set()
        tt_entries: list[dict[str, Any]] = []

        # Assign lab courses first (2-slot contiguous blocks)
        lab_specs = [s for s in sec_specs if s["type"] == "lab"]
        theory_specs = [s for s in sec_specs if s["type"] != "lab"]

        for sp in lab_specs:
            placed = False
            days_try = WEEKDAYS[sec_idx % 5:] + WEEKDAYS[: sec_idx % 5]
            for d in days_try:
                if placed:
                    break
                for p1, p2 in LAB_PAIRS:
                    if (d, p1) in sec_busy or (d, p2) in sec_busy:
                        continue
                    fid = sp["faculty"]["id"]
                    if (d, p1, fid) in fac_busy or (d, p2, fid) in fac_busy:
                        continue
                    # Find free lab room
                    room_candidates = [sp["preferredRoom"]] + [r for r in lab_rooms if r != sp["preferredRoom"]]
                    chosen_room = None
                    for rm in room_candidates:
                        if (d, p1, rm) not in room_busy and (d, p2, rm) not in room_busy:
                            chosen_room = rm
                            break
                    if not chosen_room:
                        continue

                    sec_busy.update([(d, p1), (d, p2)])
                    fac_busy.update([(d, p1, fid), (d, p2, fid)])
                    room_busy.update([(d, p1, chosen_room), (d, p2, chosen_room)])
                    st = PERIODS[p1][0]
                    et = PERIODS[p2][1]
                    sp["slots"] = [{"day": d, "startTime": st, "endTime": et, "room": chosen_room}]
                    sp["assignedRoom"] = chosen_room
                    tt_entries.append({
                        "id": f"tt-{sp['id']}-{d[:3].lower()}-{p1}",
                        "day": d,
                        "startTime": st,
                        "endTime": et,
                        "displayTime": f"{st}–{et}",
                        "subject": sp["subject"],
                        "subjectCode": sp["subjectCode"],
                        "faculty": sp["faculty"]["name"],
                        "facultyId": fid,
                        "room": chosen_room,
                        "type": "lab",
                    })
                    placed = True
                    break
            if not placed:
                raise RuntimeError(f"Unable to place lab {sp['subjectCode']} for section {sec['id']} without conflict")

        # Assign theory/tutorial single-period classes across distinct days first to distribute evenly
        for sp in theory_specs:
            fid = sp["faculty"]["id"]
            placed_slots: list[dict[str, str]] = []
            used_days_for_subj: set[str] = set()
            need = sp["weeklyPeriods"]

            period_order = [0, 1, 2, 3, 5, 6, 4, 7, 8]

            for attempt in range(2):  # pass 0 prefers least-loaded distinct days; pass 1 allows same day if tight
                day_order = sorted(
                    WEEKDAYS,
                    key=lambda d: (
                        sum(1 for dd, _ in sec_busy if dd == d),
                        (WEEKDAYS.index(d) + sec_idx + len(sp["subjectCode"])) % 5,
                    ),
                )
                for d in day_order:
                    if len(placed_slots) >= need:
                        break
                    if attempt == 0 and d in used_days_for_subj:
                        continue
                    for p in period_order:
                        if (d, p) in sec_busy or (d, p, fid) in fac_busy:
                            continue
                        room_candidates = [sp["preferredRoom"]] + [r for r in lecture_rooms if r != sp["preferredRoom"]]
                        chosen_room = None
                        for rm in room_candidates:
                            if (d, p, rm) not in room_busy:
                                chosen_room = rm
                                break
                        if not chosen_room:
                            continue

                        sec_busy.add((d, p))
                        fac_busy.add((d, p, fid))
                        room_busy.add((d, p, chosen_room))
                        used_days_for_subj.add(d)
                        st, et = PERIODS[p]
                        placed_slots.append({"day": d, "startTime": st, "endTime": et, "room": chosen_room})
                        tt_entries.append({
                            "id": f"tt-{sp['id']}-{d[:3].lower()}-{p}",
                            "day": d,
                            "startTime": st,
                            "endTime": et,
                            "displayTime": f"{st}–{et}",
                            "subject": sp["subject"],
                            "subjectCode": sp["subjectCode"],
                            "faculty": sp["faculty"]["name"],
                            "facultyId": fid,
                            "room": chosen_room,
                            "type": sp["type"],
                        })
                        break

            if not placed_slots:
                raise RuntimeError(f"Unable to schedule theory {sp['subjectCode']} for {sec['id']}")
            sp["slots"] = placed_slots
            sp["assignedRoom"] = placed_slots[0]["room"]

        # Add daily Lunch Break periods (13:10 - 14:00)
        for d in WEEKDAYS:
            tt_entries.append({
                "id": f"recess-{sec['id']}-{d[:3].lower()}",
                "day": d,
                "startTime": "13:10",
                "endTime": "14:00",
                "displayTime": "13:10–14:00",
                "subject": "Lunch Break",
                "faculty": "",
                "room": "",
                "type": "recess",
                "label": "Lunch Break",
            })

        day_rank = {d: i for i, d in enumerate(WEEKDAYS)}
        tt_entries.sort(key=lambda e: (day_rank.get(e["day"], 9), e["startTime"]))

        timetables.append({
            "id": f"tt-{sec['id']}",
            "program": sec["program"],
            "department": sec["department"],
            "year": sec["year"],
            "semester": sec["semester"],
            "section": sec["section"],
            "academicSession": sec["academicSession"],
            "isPublished": True,
            "isSynthetic": True,
            "classes": tt_entries,
            "createdAt": now_ms - 86400_000 * 60,
            "updatedAt": now_ms,
        })

    # Convert specs into ClassRecord entries (FacultyAssignment)
    for sp in section_class_specs:
        sec = sp["sectionObj"]
        slots = sp["slots"]
        schedule_str = ", ".join(f"{s['day']} {s['startTime']}-{s['endTime']}" for s in slots)
        classes.append({
            "id": sp["id"],
            "facultyId": sp["faculty"]["id"],
            "facultyName": sp["faculty"]["name"],
            "subject": sp["subject"],
            "subjectCode": sp["subjectCode"],
            "credits": sp["credits"],
            "departmentCode": sec["departmentCode"],
            "program": sec["program"],
            "department": sec["department"],
            "year": sec["year"],
            "semester": sec["semester"],
            "section": sec["section"],
            "academicSession": sec["academicSession"],
            "type": sp["type"],
            "room": sp["assignedRoom"],
            "schedule": schedule_str,
            "day": slots[0]["day"],
            "startTime": slots[0]["startTime"],
            "endTime": slots[0]["endTime"],
            "slots": slots,
            "isSynthetic": True,
            "createdAt": now_ms - 86400_000 * 90,
        })

    # 6. Pre-generate Approved Leave Requests so leave attendance aligns with historical lectures
    leave_requests: list[dict[str, Any]] = []
    leave_student_dates: dict[str, set[str]] = defaultdict(set)
    LEAVE_REASONS = [
        ("Academic", "Participation in National AI & Robotics Workshop at IIT Kharagpur"),
        ("Academic", "Inter-College Smart India Hackathon Zonal Finals"),
        ("Personal", "Sister's convocation and family commitment outstation"),
        ("Academic", "University technical paper presentation symposium"),
        ("Medical", "Seasonal viral fever rest advised by campus clinic"),
        ("Academic", "Departmental robotics project demonstration"),
    ]
    leave_sample = [s for s in students if s["id"] != "student-aarav-id"]
    rng.shuffle(leave_sample)
    target_leaves = max(25, int(150 * (cfg["students"] / 1000)))
    # Showcase leave for Aarav (pending + 1 approved earlier)
    aarav = next(s for s in students if s["id"] == "student-aarav-id")
    aarav_approved_start = ref_date - timedelta(days=28)
    while aarav_approved_start.weekday() >= 5:
        aarav_approved_start -= timedelta(days=1)
    leave_student_dates[aarav["id"]].add(aarav_approved_start.isoformat())
    leave_requests.append({
        "id": "leave-aarav-approved-1",
        "studentId": aarav["id"],
        "studentName": aarav["name"],
        "rollNumber": aarav["rollNumber"],
        "startDate": aarav_approved_start.isoformat(),
        "endDate": aarav_approved_start.isoformat(),
        "daysCount": 1,
        "reason": "Participation in Eastern India AI & ML Student Symposium",
        "type": "Academic",
        "status": "Approved",
        "submittedAt": int(datetime.combine(aarav_approved_start - timedelta(days=3), datetime.min.time(), tzinfo=IST).timestamp() * 1000),
        "reviewedAt": int(datetime.combine(aarav_approved_start - timedelta(days=2), datetime.min.time(), tzinfo=IST).timestamp() * 1000),
        "comments": "Approved with symposium participation letter.",
        "isSynthetic": True,
    })
    leave_requests.append({
        "id": "leave-aarav-pending-1",
        "studentId": aarav["id"],
        "studentName": aarav["name"],
        "rollNumber": aarav["rollNumber"],
        "startDate": (ref_date + timedelta(days=3)).isoformat(),
        "endDate": (ref_date + timedelta(days=4)).isoformat(),
        "daysCount": 2,
        "reason": "Inter-college Machine Learning Hackathon finals",
        "type": "Academic",
        "status": "Pending",
        "submittedAt": now_ms - 86400_000,
        "isSynthetic": True,
    })

    for i in range(min(target_leaves, len(leave_sample))):
        st = leave_sample[i]
        offset = rng.randint(5, max(10, (ref_date - sem_start).days - 2))
        sdate = sem_start + timedelta(days=offset)
        while sdate.weekday() >= 5 or sdate.isoformat() in holiday_set:
            sdate += timedelta(days=1)
        if sdate > ref_date:
            continue
        days_cnt = rng.choice([1, 1, 2])
        edate = sdate + timedelta(days=days_cnt - 1)
        ltype, lreason = rng.choice(LEAVE_REASONS)
        status_choice = rng.choices(["Approved", "Pending", "Rejected"], weights=[0.6, 0.25, 0.15], k=1)[0]
        if status_choice == "Approved":
            for d_off in range(days_cnt):
                leave_student_dates[st["id"]].add((sdate + timedelta(days=d_off)).isoformat())
        sub_ts = int(datetime.combine(max(sem_start, sdate - timedelta(days=2)), datetime.min.time(), tzinfo=IST).timestamp() * 1000)
        entry: dict[str, Any] = {
            "id": f"leave-{i + 1:04d}",
            "studentId": st["id"],
            "studentName": st["name"],
            "rollNumber": st["rollNumber"],
            "startDate": sdate.isoformat(),
            "endDate": edate.isoformat(),
            "daysCount": days_cnt,
            "reason": lreason,
            "type": ltype,
            "status": status_choice,
            "submittedAt": sub_ts,
            "isSynthetic": True,
        }
        if status_choice != "Pending":
            entry["reviewedAt"] = sub_ts + 43200_000
            entry["comments"] = "Approved per departmental leave policy." if status_choice == "Approved" else "Insufficient supporting schedule detail."
        leave_requests.append(entry)

    # 7. Generate Historical Lecture Sessions & Calibrated Attendance Logs (<= ref_date)
    sessions: list[dict[str, Any]] = []
    attendance: list[dict[str, Any]] = []
    corr_candidates: list[dict[str, Any]] = []

    persona_rate = {
        "consistent": (0.92, 0.98),
        "regular": (0.81, 0.90),
        "borderline": (0.72, 0.78),
        "irregular": (0.56, 0.70),
        "improving": (0.62, 0.92),
        "declining": (0.90, 0.62),
    }

    # Build weekday date lookup map
    day_dates: dict[str, list[date]] = defaultdict(list)
    cur_d = sem_start
    while cur_d < ref_date:
        if cur_d.weekday() < 5 and cur_d.isoformat() not in holiday_set:
            day_dates[WEEKDAYS[cur_d.weekday()]].append(cur_d)
        cur_d += timedelta(days=1)

    total_days_span = max(1, (ref_date - sem_start).days)

    # Keep small/medium fast using direct list appends + numpy RNG draws per session
    for cls_idx, cls in enumerate(classes):
        sec_students = students_by_section[
            f"sec-{cls['departmentCode'].lower()}-sem{1 if cls['year']=='1st Year' else 3 if cls['year']=='2nd Year' else 5 if cls['year']=='3rd Year' else 7}-{cls['section'][-1].lower()}"
        ]
        # Precompute baseline student attendance probabilities for this subject
        stu_probs = []
        for stu in sec_students:
            if stu["id"] == "student-aarav-id":
                # Keep Computer Networks near 75% threshold, ML strong (~87%), average 82-84%
                if cls["subject"] == "Computer Networks":
                    p0, p1 = 0.74, 0.76
                elif cls["subject"] == "Industrial Management":
                    p0, p1 = 0.78, 0.80
                elif "Machine Learning" in cls["subject"]:
                    p0, p1 = 0.87, 0.89
                else:
                    p0, p1 = 0.82, 0.84
            else:
                lo, hi = persona_rate[stu["_persona"]]
                p0, p1 = lo, hi
                if stu["_persona"] not in ("improving", "declining"):
                    base = rng.uniform(lo, hi)
                    p0 = p1 = max(0.45, min(0.99, base + rng.uniform(-0.04, 0.04)))
            stu_probs.append((stu, p0, p1))

        for slot in cls["slots"]:
            slot_day = slot["day"]
            st_str = slot["startTime"]
            et_str = slot["endTime"]
            room_name = slot.get("room") or cls["room"]
            is_afternoon = int(st_str.split(":")[0]) >= 14
            sh, sm = map(int, st_str.split(":"))

            for d_obj in day_dates[slot_day]:
                d_iso = d_obj.isoformat()
                # ~1.5% realistic cancelled lectures (never generate attendance for cancelled lectures)
                is_cancelled = rng.random() < 0.015
                sess_id = f"sess-{cls['id']}-{d_iso}-{st_str.replace(':', '')}"
                sess_dt = datetime(d_obj.year, d_obj.month, d_obj.day, sh, sm, tzinfo=IST)
                sess_ts = int(sess_dt.timestamp() * 1000)

                sessions.append({
                    "id": sess_id,
                    "sessionCode": f"AIT-{cls['subjectCode']}-{d_iso.replace('-', '')[4:]}-{sh:02d}",
                    "teacherId": cls["facultyId"],
                    "department": cls["department"],
                    "program": cls["program"],
                    "year": cls["year"],
                    "semester": cls["semester"],
                    "academicSession": cls["academicSession"],
                    "subject": cls["subject"],
                    "subjectCode": cls["subjectCode"],
                    "section": cls["section"],
                    "room": room_name,
                    "classId": cls["id"],
                    "status": "cancelled" if is_cancelled else "completed",
                    "startTime": st_str,
                    "endTime": et_str,
                    "startDate": d_iso,
                    "endDate": d_iso,
                    "createdAt": sess_ts,
                    "isSynthetic": True,
                })
                if is_cancelled:
                    continue

                progress = (d_obj - sem_start).days / total_days_span
                rolls = np_rng.random(len(stu_probs))

                for idx_s, (stu, p0, p1) in enumerate(stu_probs):
                    prob = p0 + (p1 - p0) * progress
                    if is_afternoon:
                        prob -= 0.02

                    log_id = f"att-{sess_id}-{stu['id']}"
                    if d_iso in leave_student_dates.get(stu["id"], ()):
                        status = "excused"
                        rec_ts = sess_ts + 120_000
                    elif rolls[idx_s] < prob:
                        # Small portion arrive late
                        if rng.random() < 0.045:
                            status = "late"
                            rec_ts = sess_ts + rng.randint(420_000, 900_000)
                        else:
                            status = "present"
                            rec_ts = sess_ts + rng.randint(30_000, 300_000)
                    else:
                        status = "absent"
                        rec_ts = sess_ts + 3000_000

                    attendance.append({
                        "id": log_id,
                        "sessionId": sess_id,
                        "studentId": stu["id"],
                        "method": "synthetic_import",
                        "status": status,
                        "subject": cls["subject"],
                        "subjectCode": cls["subjectCode"],
                        "teacherId": cls["facultyId"],
                        "department": cls["department"],
                        "section": cls["section"],
                        "date": d_iso,
                        "timestamp": rec_ts,
                        "isSynthetic": True,
                    })

                    if status == "absent" and len(corr_candidates) < 400 and rng.random() < 0.08:
                        corr_candidates.append({
                            "student": stu,
                            "sessionId": sess_id,
                            "subject": cls["subject"],
                            "date": d_iso,
                            "submittedAt": sess_ts + 86400_000,
                        })

    # Add 1 active session on reference_date for Dr. Ananya Sen (so live QR demonstration works immediately!)
    ref_iso = ref_date.isoformat()
    ananya_aarav_cls = next(
        c for c in classes if c["facultyId"] == "faculty-ananya-id" and c["section"] == "Section A" and c["subject"] == "Machine Learning"
    )
    active_sess_ts = int(datetime.combine(ref_date, datetime.min.time(), tzinfo=IST).timestamp() * 1000) + 9 * 3600_000
    sessions.append({
        "id": "sess-live-ananya-ml-sec-a",
        "sessionCode": "AIT-ML-LIVE01",
        "teacherId": ananya_aarav_cls["facultyId"],
        "department": ananya_aarav_cls["department"],
        "program": ananya_aarav_cls["program"],
        "year": ananya_aarav_cls["year"],
        "semester": ananya_aarav_cls["semester"],
        "academicSession": ananya_aarav_cls["academicSession"],
        "subject": ananya_aarav_cls["subject"],
        "subjectCode": ananya_aarav_cls["subjectCode"],
        "section": ananya_aarav_cls["section"],
        "room": ananya_aarav_cls["room"],
        "classId": ananya_aarav_cls["id"],
        "status": "active",
        "startTime": "09:00",
        "endTime": "23:59",
        "startDate": ref_iso,
        "endDate": (max(ref_date, date.today()) + timedelta(days=7)).isoformat(),
        "createdAt": active_sess_ts,
        "isSynthetic": True,
    })

    # 8. Attendance Corrections (consistent with attendance records!)
    attendance_corrections: list[dict[str, Any]] = []
    # Build lookup index for fast in-place update when Approved
    att_idx_map = {(a["sessionId"], a["studentId"]): idx for idx, a in enumerate(attendance)}

    CORR_REASONS = [
        "QR code scan failed due to weak classroom Wi-Fi synchronization",
        "Attended full lecture; biometric/QR submission timed out at bell",
        "Lab workstation switch prevented timely QR verification",
        "Faculty approved manual attendance review after seating change",
        "Campus network interruption during check-in window",
    ]

    # Reserve 1 pending correction for Aarav
    aarav_absent_cand = next((c for c in corr_candidates if c["student"]["id"] == "student-aarav-id"), None)
    if not aarav_absent_cand:
        # locate an absent record for Aarav cleanly
        for idx, a in enumerate(attendance):
            if a["studentId"] == "student-aarav-id" and a["status"] == "absent":
                aarav_absent_cand = {
                    "student": aarav,
                    "sessionId": a["sessionId"],
                    "subject": a["subject"],
                    "date": a["date"],
                    "submittedAt": a["timestamp"] + 43200_000,
                }
                break
    if aarav_absent_cand:
        attendance_corrections.append({
            "id": "corr-aarav-pending-1",
            "studentId": aarav["id"],
            "studentName": aarav["name"],
            "rollNumber": aarav["rollNumber"],
            "sessionId": aarav_absent_cand["sessionId"],
            "subject": aarav_absent_cand["subject"],
            "sessionDate": aarav_absent_cand["date"],
            "reason": "QR check-in interrupted during classroom network switch",
            "requestedStatus": "Present",
            "status": "Pending",
            "submittedAt": now_ms - 43200_000,
            "isSynthetic": True,
        })

    target_corrs = min(len(corr_candidates), max(20, int(110 * (cfg["students"] / 1000))))
    for idx in range(target_corrs):
        c = corr_candidates[idx]
        st = c["student"]
        if st["id"] == "student-aarav-id" and aarav_absent_cand and c["sessionId"] == aarav_absent_cand["sessionId"]:
            continue
        status = rng.choices(["Approved", "Pending", "Rejected"], weights=[0.55, 0.30, 0.15], k=1)[0]
        rec: dict[str, Any] = {
            "id": f"corr-{idx + 1:04d}",
            "studentId": st["id"],
            "studentName": st["name"],
            "rollNumber": st["rollNumber"],
            "sessionId": c["sessionId"],
            "subject": c["subject"],
            "sessionDate": c["date"],
            "reason": rng.choice(CORR_REASONS),
            "requestedStatus": "Present",
            "status": status,
            "submittedAt": c["submittedAt"],
            "isSynthetic": True,
        }
        if status != "Pending":
            rec["reviewedAt"] = c["submittedAt"] + 86400_000
            rec["reviewerComments"] = (
                "Verified against classroom register and approved." if status == "Approved" else "Not listed in physical sign-in sheet."
            )
        if status == "Approved":
            a_i = att_idx_map.get((c["sessionId"], st["id"]))
            if a_i is not None:
                attendance[a_i]["status"] = "present"
                attendance[a_i]["method"] = "manual"
        elif status == "Pending":
            a_i = att_idx_map.get((c["sessionId"], st["id"]))
            if a_i is not None and rng.random() < 0.5:
                attendance[a_i]["status"] = "pending_review"
        attendance_corrections.append(rec)

    # 9. Assignments & Submissions (400+ assignments, 7,500+ submissions)
    assignments: list[dict[str, Any]] = []
    submissions: list[dict[str, Any]] = []

    for cls_idx, cls in enumerate(classes):
        sec_id = f"sec-{cls['departmentCode'].lower()}-sem{1 if cls['year']=='1st Year' else 3 if cls['year']=='2nd Year' else 5 if cls['year']=='3rd Year' else 7}-{cls['section'][-1].lower()}"
        sec_students = students_by_section[sec_id]
        templates = ASSIGNMENT_TEMPLATES.get(
            cls["subject"],
            [
                (f"{cls['subject']} — Analytical Problem Set", f"Solve structured analytical exercises covering core {cls['subject']} modules and show derivations."),
                (f"{cls['subject']} — Applied Case Study", f"Document a real engineering system design applying {cls['subject']} ({cls['subjectCode']}) principles."),
            ],
        )

        # Create 2 assignments per class (~480 assignments across 240 classes in medium!)
        for t_idx in range(2):
            title_t, desc_t = templates[t_idx % len(templates)]
            is_upcoming = t_idx == 1
            created_d = sem_start + timedelta(days=15 if t_idx == 0 else max(25, total_days_span - 14))
            due_d = (created_d + timedelta(days=18)) if not is_upcoming else (ref_date + timedelta(days=5 + (cls_idx % 9)))
            due_iso = min(due_d, ref_date + timedelta(days=20)).isoformat()

            asgn_id = f"asgn-{cls['id']}-{t_idx + 1}"
            assignments.append({
                "id": asgn_id,
                "title": title_t,
                "subject": cls["subject"],
                "subjectCode": cls["subjectCode"],
                "description": desc_t,
                "faculty": cls["facultyName"],
                "facultyId": cls["facultyId"],
                "department": cls["department"],
                "program": cls["program"],
                "semester": cls["semester"],
                "section": cls["section"],
                "createdDate": created_d.isoformat(),
                "dueDate": due_iso,
                "points": 100,
                "submissionInstructions": "Upload structured PDF solution summary or annotated source code notes before 23:59 IST.",
                "isSynthetic": True,
            })

            # Generate submissions (approx 90% submitted for past assignments, ~45% early for upcoming)
            for s_pos, st in enumerate(sec_students):
                if is_upcoming and st["id"] == "student-aarav-id" and cls["subject"] in ("Machine Learning", "Database Management Systems"):
                    # Keep upcoming assignments pending for Aarav showcase!
                    continue
                submit_chance = 0.92 if not is_upcoming else 0.40
                if rng.random() > submit_chance:
                    continue

                max_sub_day = ref_date if is_upcoming else min(ref_date, date.fromisoformat(due_iso) + timedelta(days=1))
                min_sub_day = created_d + timedelta(days=1)
                if min_sub_day > max_sub_day:
                    min_sub_day = max_sub_day
                sub_day = min_sub_day + timedelta(days=rng.randint(0, max(0, (max_sub_day - min_sub_day).days)))
                sub_ts = int(datetime.combine(sub_day, datetime.min.time(), tzinfo=IST).timestamp() * 1000) + rng.randint(32400_000, 75600_000)

                is_late = sub_day > date.fromisoformat(due_iso)
                is_graded = (not is_upcoming and rng.random() < 0.85) or (st["id"] == "student-aarav-id" and not is_upcoming)
                score = rng.randint(72, 98) if not is_late else rng.randint(60, 82)
                g_letter, _ = grade_from_marks(score, 100)
                st_status = "graded" if is_graded else ("late" if is_late else "submitted")

                sub_entry: dict[str, Any] = {
                    "id": f"sub-{asgn_id}-{st['id']}",
                    "assignmentId": asgn_id,
                    "studentId": st["id"],
                    "studentName": st["name"],
                    "notes": f"Completed {title_t} for {cls['subject']} ({cls['subjectCode']}) with test verification and complexity/methodology write-up.",
                    "submittedAt": sub_ts,
                    "status": st_status,
                    "isSynthetic": True,
                }
                if is_graded:
                    sub_entry["grade"] = f"{score}/100 ({g_letter})"
                    sub_entry["score"] = score
                    sub_entry["gradedAt"] = sub_ts + 172800_000
                    sub_entry["feedback"] = f"Well-structured work on {title_t}. Check edge-case boundary validation for full credit."
                submissions.append(sub_entry)

    # 10. Generate 200+ Real Course Materials (.md files on disk, valid download links)
    materials: list[dict[str, Any]] = []
    material_files_content: list[tuple[str, str]] = []

    if not dry_run:
        if files_dir.exists():
            shutil.rmtree(files_dir)
        files_dir.mkdir(parents=True, exist_ok=True)

    seen_dept_sem_subj: set[tuple[str, str, str]] = set()
    for cls in classes:
        key = (cls["departmentCode"], cls["semester"], cls["subjectCode"])
        if key in seen_dept_sem_subj:
            continue
        seen_dept_sem_subj.add(key)

        topics = MATERIAL_TOPICS.get(cls["subject"])
        if not topics:
            topics = [
                (
                    f"{cls['subject']} — Comprehensive Unit 1 & 2 Notes",
                    "Unit 1–2",
                    [
                        f"**Foundational Principles of {cls['subject']} ({cls['subjectCode']}):** Core theory, mathematical abstractions, and system invariants.",
                        f"**Applied Engineering Workflow:** Step-by-step analysis techniques used in {cls['department']} curricula.",
                        "**Design Guidelines:** Performance bottlenecks, error bounds, and standardized testing checklists.",
                    ],
                    [
                        f"Summarize the primary design trade-offs studied in {cls['subject']}.",
                        f"How are theoretical guarantees of {cls['subjectCode']} verified experimentally?",
                    ],
                ),
                (
                    f"{cls['subject']} — Revision Sheet & Solved Problems",
                    "Revision Guide",
                    [
                        f"**Quick Formula & Concept Sheet:** Key theorems, metrics, and definitions for Continuous Assessments and End-Semester examinations.",
                        f"**Common Examination Pitfalls:** Boundary conditions, unit conversions, and verification steps.",
                    ],
                    [
                        f"Work through a representative numerical/design problem from {cls['subject']}.",
                    ],
                ),
            ]

        for t_i, (mtitle, munit, mpoints, mviva) in enumerate(topics):
            mat_id = f"mat-{cls['departmentCode'].lower()}-{cls['subjectCode'].lower()}-{t_i + 1}"
            pub_d = (sem_start + timedelta(days=7 + t_i * 14)).isoformat()
            md_text = build_material_markdown(
                title=mtitle,
                subject=cls["subject"],
                subject_code=cls["subjectCode"],
                unit=munit,
                faculty=cls["facultyName"],
                semester=cls["semester"],
                pub_date=pub_d,
                points=mpoints,
                viva_questions=mviva,
            )
            size_kb = max(1, round(len(md_text.encode("utf-8")) / 1024, 1))
            materials.append({
                "id": mat_id,
                "subject": cls["subject"],
                "subjectCode": cls["subjectCode"],
                "unit": munit,
                "title": mtitle,
                "description": f"{munit} lecture notes, worked engineering examples, and viva preparation guide for {cls['subject']}.",
                "fileUrl": f"/api/materials/{mat_id}/download",
                "fileType": "document",
                "fileSize": f"{size_kb} KB",
                "faculty": cls["facultyName"],
                "facultyId": cls["facultyId"],
                "department": cls["department"],
                "publicationDate": pub_d,
                "program": cls["program"],
                "semester": cls["semester"],
                "section": "",  # applies to all sections in dept+semester!
                "isSynthetic": True,
            })
            material_files_content.append((f"{mat_id}.md", md_text))

    # 11. Examinations (80+ across sections/subjects, upcoming + completed CA1/CA2/CA3)
    exams: list[dict[str, Any]] = []
    EXAM_ROOMS = [r["name"] for r in CLASSROOMS if r["type"] == "lecture"]
    exam_counter = 1
    for sec_idx, sec in enumerate(sections):
        courses = CURRICULUM[sec["departmentCode"]][sec["semesterNum"]]
        # End-sem + CA3 schedules for core theory subjects
        for c_idx, (scode, sname, _cr, ctype) in enumerate(courses[:4]):
            ex_date = ref_date + timedelta(days=7 + c_idx * 2 + (sec_idx % 3))
            while ex_date.weekday() >= 5:
                ex_date += timedelta(days=1)
            exams.append({
                "id": f"exam-{exam_counter:04d}",
                "title": f"End-Semester Examination — {sname}",
                "examType": "End-Semester" if ctype == "theory" else "Practical",
                "subject": sname,
                "subjectCode": scode,
                "department": sec["department"],
                "program": sec["program"],
                "year": sec["year"],
                "semester": sec["semester"],
                "section": sec["section"],
                "academicSession": sec["academicSession"],
                "date": ex_date.isoformat(),
                "startTime": "10:00" if c_idx % 2 == 0 else "14:00",
                "endTime": "13:00" if c_idx % 2 == 0 else "17:00",
                "room": EXAM_ROOMS[(sec_idx + c_idx) % len(EXAM_ROOMS)],
                "maxMarks": 100,
                "facultyName": sec["advisorName"],
                "isSynthetic": True,
            })
            exam_counter += 1

    # 12. Performance Records (Credit-weighted SGPA/CGPA across completed semesters + current CA scores)
    performance: list[dict[str, Any]] = []
    for st in students:
        dcode = st["departmentCode"]
        cur_sem = 1 if st["year"] == "1st Year" else 3 if st["year"] == "2nd Year" else 5 if st["year"] == "3rd Year" else 7
        # Slightly noisy academic aptitude independent of attendance (realistic partial correlation only)
        theory_bias = rng.uniform(-6, 12)
        lab_bias = rng.uniform(-4, 14)

        cum_credits = 0
        cum_weighted_gp = 0.0

        for sem_i in range(1, cur_sem + 1):
            is_current = sem_i == cur_sem
            sem_courses = CURRICULUM[dcode][sem_i]
            subj_marks: list[dict[str, Any]] = []
            sem_credits = 0
            sem_weighted_gp = 0.0

            for scode, sname, credits, ctype in sem_courses:
                bias = lab_bias if ctype == "lab" else theory_bias
                base_score = max(44, min(97, round(rng.gauss(76 + bias * 0.5, 8))))
                ca1 = min(25, max(10, round(base_score * 0.25 + rng.uniform(-2, 2))))
                ca2 = min(25, max(10, round(base_score * 0.25 + rng.uniform(-2, 2))))
                ca3 = min(25, max(10, round(base_score * 0.25 + rng.uniform(-2, 2)))) if not is_current or rng.random() < 0.8 else None

                if is_current:
                    # Current semester: only Continuous Assessment marks published, NO future end-sem result!
                    published_pts = ca1 + ca2 + (ca3 or 0)
                    max_pts = 75 if ca3 is not None else 50
                    g_letter, gp = grade_from_marks(published_pts, max_pts)
                    subj_marks.append({
                        "subjectCode": scode,
                        "subjectName": sname,
                        "credits": credits,
                        "gradePoints": gp,
                        "internalMarks": ca1 + ca2,
                        "assignmentMarks": ca3,
                        "totalMarks": published_pts,
                        "maxMarks": max_pts,
                        "grade": g_letter,
                        "assessmentBreakdown": {"ca1": ca1, "ca2": ca2, "ca3": ca3},
                        "publishedDate": (ref_date - timedelta(days=5)).isoformat(),
                        "facultyFeedback": f"Strong analytical progress in {sname}; focus on derivation clarity." if gp >= 8 else f"Consistent effort in {sname}; revise practice problem sets before End-Sem.",
                    })
                else:
                    internal = ca1 + ca2
                    end_sem = max(20, min(60, round(base_score * 0.6)))
                    assign_m = max(5, min(15, round(base_score * 0.15)))
                    total = min(100, internal + end_sem + assign_m)
                    # Wait cap properly: ca1(15)+ca2(15)+assign(10)+end(60)=100
                    internal_scaled = round(total * 0.25)
                    assign_scaled = round(total * 0.15)
                    end_scaled = total - internal_scaled - assign_scaled
                    g_letter, gp = grade_from_marks(total, 100)
                    sem_credits += credits
                    sem_weighted_gp += credits * gp
                    cum_credits += credits
                    cum_weighted_gp += credits * gp

                    subj_marks.append({
                        "subjectCode": scode,
                        "subjectName": sname,
                        "credits": credits,
                        "gradePoints": gp,
                        "internalMarks": internal_scaled,
                        "assignmentMarks": assign_scaled,
                        "examMarks": end_scaled,
                        "totalMarks": total,
                        "maxMarks": 100,
                        "grade": g_letter,
                        "assessmentBreakdown": {"ca1": ca1, "ca2": ca2, "ca3": ca3, "endSem": end_scaled},
                        "facultyFeedback": f"Solid mastery of {sname} outcomes.",
                    })

            if is_current:
                # Current in-progress semester shows ongoing assessment record + cumulative CGPA from completed semesters
                prev_cgpa = round(cum_weighted_gp / cum_credits, 2) if cum_credits > 0 else None
                performance.append({
                    "id": f"perf-{st['id']}-sem{sem_i}",
                    "studentId": st["id"],
                    "semester": f"Semester {sem_i}",
                    "academicSession": "2026-2027",
                    "sgpa": None,
                    "cgpa": prev_cgpa,
                    "subjects": subj_marks,
                    "isSynthetic": True,
                    "updatedAt": now_ms - 86400_000 * 3,
                })
            else:
                sgpa = round(sem_weighted_gp / sem_credits, 2) if sem_credits > 0 else 0.0
                cgpa = round(cum_weighted_gp / cum_credits, 2) if cum_credits > 0 else sgpa
                sess_year = st["admissionYear"] + ((sem_i - 1) // 2)
                performance.append({
                    "id": f"perf-{st['id']}-sem{sem_i}",
                    "studentId": st["id"],
                    "semester": f"Semester {sem_i}",
                    "academicSession": f"{sess_year}-{sess_year + 1}",
                    "sgpa": sgpa,
                    "cgpa": cgpa,
                    "subjects": subj_marks,
                    "isSynthetic": True,
                    "updatedAt": now_ms - 86400_000 * (30 * (cur_sem - sem_i)),
                })

    # 13. Announcements (100+)
    announcements: list[dict[str, Any]] = []
    ANN_TEMPLATES = [
        ("End-Semester Examination Schedule Published", "Academic Office", "important", "Examinations", "The official End-Semester Theory & Practical Examination datesheet for 2026–2027 has been released."),
        ("Machine Learning Laboratory Rescheduled", "Dr. Ananya Sen", "important", "Academic", "AI502L Sec A & B project checkpoints will be conducted in AI & ML Laboratory this Friday."),
        ("DBMS Normalization Assignment Deadline Extended", "Department Coordinator", "general", "Assignments", "Assignment 1 submission window has been extended by 48 hours due to scheduled server maintenance."),
        ("Campus Placement Orientation — B.Tech 3rd & 4th Year", "Training & Placement Cell", "urgent", "Careers", "Mandatory pre-placement technical & aptitude briefing in Auditorium Block A at 15:30 IST."),
        ("Apex TechFest 2026 — Hackathon & Paper Presentation", "Student Innovation Council", "general", "Events", "Registrations are open for AI Systems Track, Cloud Security Track, and Robotics Challenge."),
        ("Departmental Research Seminar on Generative AI", "Dept of CSE (AI & ML)", "general", "Seminar", "Guest lecture on Retrieval-Augmented Generation and vector search scaling in Block A Seminar Hall."),
        ("Continuous Assessment (CA3) Internal Marks Published", "Controller of Examinations", "important", "Examinations", "Students may verify CA3 component marks under Performance and report discrepancies within 3 working days."),
        ("Central Library Maintenance & Digital Access Notice", "Library Administration", "general", "Infrastructure", "Physical reading wing closes at 19:00 IST Saturday for HVAC servicing; digital portals remain 24x7 online."),
        ("Minimum 75% Attendance Advisory Review", "Academic Administrator", "urgent", "Compliance", "Students below 75% cumulative attendance must consult faculty advisors and submit valid medical/academic leave documents."),
        ("Internship Preparation Workshop Series", "Career Development Office", "general", "Careers", "Resume clinics, DSA mock interviews, and ML portfolio reviews scheduled across Wednesdays."),
    ]
    for idx in range(max(40, int(105 * (cfg["students"] / 1000)))):
        t_title, t_auth, t_prio, t_cat, t_body = ANN_TEMPLATES[idx % len(ANN_TEMPLATES)]
        d_obj = ref_date - timedelta(days=rng.randint(0, max(14, (ref_date - sem_start).days)))
        target_sec = sections[idx % len(sections)] if idx % 3 != 0 else None
        announcements.append({
            "id": f"ann-{idx + 1:04d}",
            "title": t_title if idx < len(ANN_TEMPLATES) else f"{t_title} ({target_sec['departmentCode'] if target_sec else 'Campus'})",
            "content": t_body,
            "publishedDate": d_obj.isoformat(),
            "author": t_auth,
            "authorRole": "Academic Administration" if idx % 2 == 0 else "Faculty Coordinator",
            "priority": t_prio,
            "category": t_cat,
            "program": "B.Tech" if target_sec else None,
            "semester": target_sec["semester"] if (target_sec and idx % 2 == 1) else None,
            "section": target_sec["section"] if (target_sec and idx % 4 == 1) else None,
            "isSynthetic": True,
        })

    # 14. Notifications (3,000+ across students & faculty, linking to actual portal routes)
    notifications: list[dict[str, Any]] = []
    NOTIF_TEMPLATES = [
        ("Attendance Threshold Update", "Your semester attendance record was updated from verified lecture logs.", "info", "/student/attendance"),
        ("New Assignment Published", "Course faculty published a new graded problem set for your section.", "info", "/student/assignments"),
        ("Course Material Available", "New unit lecture notes and solved viva questions uploaded.", "success", "/student/materials"),
        ("Upcoming Examination Notice", "Check room allotment and reporting schedule in Timetable & Exams.", "warning", "/student/performance"),
        ("Campus Circular Published", "Read the latest departmental notice under Announcements.", "info", "/student/announcements"),
    ]
    notif_per_student = max(2, min(4, round(3000 / max(1, len(students)))))
    for st in students:
        for k in range(notif_per_student):
            ntitle, nmsg, ntype, nlink = NOTIF_TEMPLATES[(k + hash(st["id"])) % len(NOTIF_TEMPLATES)]
            notifications.append({
                "id": f"notif-{st['id']}-{k + 1}",
                "userId": st["id"],
                "title": ntitle,
                "message": nmsg,
                "type": ntype,
                "timestamp": now_ms - rng.randint(3600_000, 86400_000 * 21),
                "isRead": k >= 2,
                "link": nlink,
                "isSynthetic": True,
            })
    for fac in faculty_list:
        notifications.append({
            "id": f"notif-{fac['id']}-1",
            "userId": fac["id"],
            "title": "Section Teaching Schedule Active",
            "message": f"Your 2026-2027 teaching assignments and lecture timetables for {fac['department']} are active.",
            "type": "info",
            "timestamp": now_ms - 86400_000,
            "isRead": False,
            "link": "/teacher/classes",
            "isSynthetic": True,
        })

    settings_list = [
        {
            "userId": st["id"],
            "emailNotifications": True,
            "attendanceAlerts": True,
            "assignmentReminders": True,
            "announcementAlerts": True,
            "theme": "system",
            "updatedAt": now_ms,
        }
        for st in students[:100]
    ]

    summary = {
        "institution": institution["name"],
        "size": size,
        "seed": seed,
        "referenceDate": ref_date.isoformat(),
        "outputDir": str(target_dir),
        "dryRun": dry_run,
        "counts": {
            "departments": len(DEPARTMENTS),
            "sections": len(sections),
            "classrooms": len([r for r in CLASSROOMS if r["type"] == "lecture"]),
            "laboratories": len([r for r in CLASSROOMS if r["type"] == "lab"]),
            "users": len(users),
            "students": len(students),
            "faculty": len(faculty_list),
            "admins": cfg["admins"],
            "distinctCurriculumSubjects": len({c[0] for dept_map in CURRICULUM.values() for clist in dept_map.values() for c in clist}),
            "classes": len(classes),
            "timetables": len(timetables),
            "sessions": len(sessions),
            "attendance": len(attendance),
            "assignments": len(assignments),
            "submissions": len(submissions),
            "materials": len(materials),
            "exams": len(exams),
            "performance": len(performance),
            "announcements": len(announcements),
            "leaveRequests": len(leave_requests),
            "attendanceCorrections": len(attendance_corrections),
            "notifications": len(notifications),
        },
        "generatedAt": datetime.now(IST).isoformat(),
        "isSynthetic": True,
    }

    if not dry_run:
        target_dir.mkdir(parents=True, exist_ok=True)
        write_json = lambda fname, obj, compact=False: (target_dir / fname).write_text(
            json.dumps(obj, separators=(",", ":")) if compact else json.dumps(obj, indent=2),
            encoding="utf-8",
        )
        write_json("institution.json", institution)
        write_json("dataset-meta.json", summary)
        write_json("users.json", users, compact=len(users) > 500)
        write_json("classes.json", classes)
        write_json("timetables.json", timetables)
        write_json("sessions.json", sessions, compact=True)
        write_json("attendance.json", attendance, compact=True)
        write_json("assignments.json", assignments)
        write_json("submissions.json", submissions, compact=True)
        write_json("materials.json", materials)
        write_json("exams.json", exams)
        write_json("performance.json", performance, compact=True)
        write_json("announcements.json", announcements)
        write_json("leave_requests.json", leave_requests)
        write_json("attendance_corrections.json", attendance_corrections)
        write_json("notifications.json", notifications, compact=True)
        write_json("settings.json", settings_list)
        for fname, content in material_files_content:
            (files_dir / fname).write_text(content, encoding="utf-8")

    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate Apex Institute of Technology synthetic dataset.")
    parser.add_argument("--size", choices=["small", "medium", "large"], default="medium")
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--reference-date", default=None, help="YYYY-MM-DD (defaults to today)")
    parser.add_argument("--output-dir", default=None, help="Output directory (defaults to server/data-synthetic)")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    out = Path(args.output_dir) if args.output_dir else None
    result = generate_college_dataset(
        size=args.size,
        seed=args.seed,
        reference_date_str=args.reference_date,
        output_dir=out,
        dry_run=args.dry_run,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
