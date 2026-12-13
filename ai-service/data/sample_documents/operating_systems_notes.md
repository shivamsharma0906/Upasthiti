# Operating Systems — Core Concepts & Process Scheduling

Page 1

## 1. CPU Scheduling Algorithms
CPU scheduling selects which process in the ready queue executes next on a processor core.

- **FCFS (First-Come, First-Served):** Non-preemptive scheduling where processes run strictly in arrival order. Simple via FIFO queue, but suffers from the **convoy effect** when a long CPU-bound process blocks shorter I/O-bound jobs, inflating average waiting time.
- **SJF (Shortest Job First):** Executes the process with the smallest next CPU burst; provably minimizes average waiting time but requires predicting future burst lengths (often estimated with exponential averaging).
- **Round Robin (RR):** Preemptive scheduling designed for time-sharing systems. Each process receives a fixed **time quantum** `q` (typically 10–100 ms). If `q` is too large, RR degenerates into FCFS; if `q` is too small, excessive context switches degrade throughput.

Page 2

## 2. Deadlock Conditions & Prevention
A **deadlock** occurs when a set of blocked processes each holds at least one resource and waits indefinitely to acquire another resource held by a process in the same set.

Four **Coffman conditions** must hold simultaneously for deadlock:
1. **Mutual Exclusion:** At least one non-shareable resource mode exists.
2. **Hold and Wait:** A process holds allocated resources while requesting additional resources.
3. **No Preemption:** Resources cannot be forcibly reclaimed; only released voluntarily.
4. **Circular Wait:** A closed chain of processes exists where each awaits a resource held by the next.

Breaking any one Coffman condition prevents deadlock (e.g., imposing a global linear resource ordering eliminates Circular Wait). Deadlock avoidance algorithms such as the **Banker's Algorithm** inspect resource-allocation state safety prior to granting requests.

Page 3

## 3. Disk Scheduling & Synchronization
Disk arm scheduling reduces seek time across cylinders:
- **SSTF (Shortest Seek Time First):** Services the pending request closest to the current disk head position, minimizing immediate head movement but risking starvation for distant tracks.
- **SCAN (Elevator Algorithm):** Sweeps the head back and forth across the platter, bounding waiting variance.

For process synchronization, a **semaphore** (`wait(S)` / `signal(S)`) coordinates critical sections, while **paging** eliminates external fragmentation by dividing virtual memory into fixed-size pages mapped to physical frames via a page table and TLB.
