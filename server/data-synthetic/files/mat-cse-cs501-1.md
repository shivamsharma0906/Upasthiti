# Operating Systems — Process Management & CPU Scheduling

**Institution:** Apex Institute of Technology (Kolkata)  
**Subject:** Operating Systems (`CS501`)  
**Unit:** Unit 2 | **Semester:** 5th Semester  
**Prepared by:** Dr. Tanisha Kapoor  
**Published:** 2026-08-14

---

## 1. Core Concepts & Formal Definitions

- A **process** is a program in execution comprising text, data, stack, and heap segments along with its Process Control Block (PCB).

- **Process States:** New, Ready, Running, Waiting (Blocked), and Terminated. Context switches save CPU registers and program counters cleanly.

- **CPU Scheduling Metrics:** CPU Utilization, Throughput, Turnaround Time ($TAT = CT - AT$), Waiting Time ($WT = TAT - BT$), and Response Time.

- **FCFS vs SJF vs Round Robin:** Shortest Job First is optimal for minimizing average waiting time, while Round Robin bounds interactive response time using time quantum $q$.

- **Deadlock Characterization (Coffman Conditions):** Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait must hold simultaneously.

## 2. Worked Engineering Example

Consider applying core principles of **Operating Systems** (CS501) on an engineering dataset or system trace. First verify boundary constraints and invariants from Unit 2. Next evaluate time/space tradeoffs or analytical precision, and document assumptions clearly before reporting empirical results.

## 3. Practice & Viva Review Questions

1. What are the 4 Coffman conditions required for a deadlock?
2. How does Banker's Algorithm verify whether an allocation leaves the system in a safe state?
3. Why is Shortest Remaining Time First (SRTF) preferable over FCFS for interactive workloads?
