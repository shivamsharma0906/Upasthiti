# Computer Networks — TCP/IP, Congestion Control & Routing

Page 1

## 1. OSI Model & TCP vs UDP
- **TCP (Transmission Control Protocol):** Connection-oriented transport using a **3-way handshake (`SYN`, `SYN-ACK`, `ACK`)**, reliable ordered delivery, flow control via sliding windows, and congestion control (AIMD, Slow Start).
- **UDP (User Datagram Protocol):** Connectionless, minimal header overhead (8 bytes), low-latency delivery suitable for DNS lookups, streaming media, and real-time gaming.

Page 2

## 2. Routing Protocols & HTTP
- **Link-State Routing (OSPF):** Nodes flood link-state advertisements and compute shortest path trees locally using **Dijkstra's algorithm**.
- **Distance-Vector Routing (RIP):** Routers exchange routing tables with immediate neighbors via **Bellman-Ford**, susceptible to count-to-infinity mitigated by split horizon.
- **HTTPS (TLS 1.3):** Encrypts application traffic in 1-RTT using ephemeral Diffie-Hellman forward secrecy (`ECDHE`) and AEAD ciphers.
