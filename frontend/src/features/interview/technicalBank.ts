/**
 * Free technical question bank (no AI needed to ask): 100 questions across Operating Systems, Computer Networks,
 * DBMS & SQL and Java & DSA. Each has a reference answer that is sent to the evaluator as a correctness guide.
 * Questions are shuffled so the same topic never comes twice in a row, starting at medium difficulty.
 */
export type TechTopic = "Operating Systems" | "Computer Networks" | "DBMS & SQL" | "Java & DSA";
export type Level = "easy" | "medium" | "hard";
export interface TechQuestion { topic: TechTopic; level: Level; q: string; hint: string; ideal: string }

const HINTS: Record<TechTopic, string> = {"Operating Systems": "Define it first, then give an example.", "Computer Networks": "Name the layer or protocol, then explain how it works.", "DBMS & SQL": "Define it, then give a small SQL example or trade-off.", "Java & DSA": "State the idea, then give time and space complexity."};

const ROWS: [TechTopic, Level, string, string][] = [
  ["Operating Systems", "easy", "What is the difference between a process and a thread?", "A process has its own address space; threads of one process share code, heap and files but have separate stacks and registers. Threads are lighter to create and switch."],
  ["Operating Systems", "easy", "What is an operating system and what are its main functions?", "Software between hardware and users: process, memory, file and device management, security and the user interface."],
  ["Operating Systems", "easy", "What is a system call? Give examples.", "The interface through which a user program asks the kernel for a service, like read, write, fork, exec. It switches from user mode to kernel mode."],
  ["Operating Systems", "easy", "What is the difference between user mode and kernel mode?", "Kernel mode can run privileged instructions and access hardware; user mode cannot, which protects the system. System calls and interrupts switch modes."],
  ["Operating Systems", "easy", "What is a context switch and why is it costly?", "Saving the state of one process and loading another's. It costs CPU time, flushes caches and TLB entries, and does no useful work itself."],
  ["Operating Systems", "easy", "Explain the states of a process.", "New, ready, running, waiting (blocked), terminated. A process moves ready to running when scheduled, to waiting on I/O, and back to ready."],
  ["Operating Systems", "medium", "Compare FCFS, SJF, Round Robin and Priority scheduling.", "FCFS is simple but causes convoy effect; SJF gives minimum average waiting time but can starve long jobs; Round Robin uses a time quantum for fairness; Priority can starve low priority, fixed by aging."],
  ["Operating Systems", "medium", "What is a deadlock and what four conditions must hold for it?", "Processes wait forever for resources held by each other. Mutual exclusion, hold and wait, no preemption and circular wait must all hold."],
  ["Operating Systems", "medium", "How can deadlocks be prevented, avoided or detected?", "Prevention breaks one of the four conditions; avoidance uses Banker's algorithm with safe states; detection builds a wait-for graph and recovers by killing or preempting."],
  ["Operating Systems", "medium", "Explain virtual memory and what happens on a page fault.", "Virtual memory lets processes use more address space than RAM. On a page fault the OS finds the page on disk, loads it into a free frame, updates the page table and restarts the instruction."],
  ["Operating Systems", "medium", "What is paging and how does it differ from segmentation?", "Paging splits memory into fixed-size pages and frames, removing external fragmentation. Segmentation uses variable logical units like code and stack, and can cause external fragmentation."],
  ["Operating Systems", "medium", "Explain page replacement algorithms like FIFO, LRU and Optimal.", "FIFO evicts the oldest page and can show Belady's anomaly; LRU evicts the least recently used and approximates optimal; Optimal evicts the page used farthest in future and is only a benchmark."],
  ["Operating Systems", "medium", "What is thrashing and how do you handle it?", "The system spends more time swapping pages than executing because working sets do not fit in memory. Fix with working-set model, page-fault frequency control, fewer processes or more RAM."],
  ["Operating Systems", "medium", "What is the difference between a mutex and a semaphore?", "A mutex is a lock with an owner, giving mutual exclusion. A semaphore is a counter for signalling or limiting access to several resources, and any thread can signal it."],
  ["Operating Systems", "medium", "Explain the producer-consumer problem and its solution.", "Producers and consumers share a bounded buffer. Use a mutex for the buffer plus two semaphores, empty slots and full slots, so producers wait when full and consumers wait when empty."],
  ["Operating Systems", "medium", "What is a race condition and how do you avoid it?", "The result depends on the timing of threads accessing shared data. Avoid with locks, atomic operations, critical sections, or by avoiding shared mutable state."],
  ["Operating Systems", "medium", "What is the difference between internal and external fragmentation?", "Internal: unused space inside an allocated block. External: free memory is scattered in small pieces so a large request fails. Paging removes external; compaction can fix it."],
  ["Operating Systems", "medium", "What is a TLB and why is it used?", "Translation Lookaside Buffer is a small fast cache of recent page table entries. A hit avoids an extra memory access for translation and speeds up address lookup."],
  ["Operating Systems", "medium", "What is the difference between preemptive and non-preemptive scheduling?", "Preemptive scheduling can take the CPU from a running process, good for responsiveness. Non-preemptive lets a process run until it blocks or finishes, simpler but can hurt response time."],
  ["Operating Systems", "medium", "Explain the Banker's algorithm.", "A deadlock-avoidance algorithm: before granting a request it checks that the system stays in a safe state where some order lets every process finish, using available, max and allocation matrices."],
  ["Operating Systems", "hard", "What is priority inversion and how is it solved?", "A high-priority task waits for a lock held by a low-priority task that is preempted by a medium one. Solved with priority inheritance or priority ceiling."],
  ["Operating Systems", "hard", "How do the Linux fork and exec system calls work together?", "fork creates a child copy of the process, using copy-on-write; exec replaces the child's memory with a new program. The parent can wait for the child."],
  ["Operating Systems", "hard", "A server's CPU is low but latency is high and many threads are blocked. How would you investigate?", "Check I/O wait, lock contention, thread dumps, connection pool limits, disk and network. Blocked threads suggest waiting on locks or I/O rather than computation."],
  ["Operating Systems", "hard", "What is the difference between a zombie and an orphan process?", "A zombie finished but its parent has not read its exit status, so its entry remains. An orphan's parent died first and init adopts it."],
  ["Operating Systems", "hard", "Explain inter-process communication mechanisms.", "Pipes, named pipes, message queues, shared memory, sockets and signals. Shared memory is fastest but needs synchronization; message passing is simpler and safer."],
  ["Computer Networks", "easy", "What are the layers of the OSI model?", "Physical, Data Link, Network, Transport, Session, Presentation, Application. Each layer serves the one above and uses the one below."],
  ["Computer Networks", "easy", "What is the difference between the OSI model and the TCP/IP model?", "OSI has seven layers and is a reference model; TCP/IP has four or five layers (link, internet, transport, application) and is what the internet actually uses."],
  ["Computer Networks", "easy", "What happens when you type a URL in the browser and press Enter?", "Browser checks cache, DNS resolves the name to an IP, a TCP connection and TLS handshake are made, an HTTP request is sent, the server responds and the browser renders it."],
  ["Computer Networks", "easy", "What is the difference between a hub, a switch and a router?", "A hub repeats data to all ports; a switch forwards frames by MAC address within a LAN; a router forwards packets between networks using IP addresses."],
  ["Computer Networks", "easy", "What is an IP address and what is the difference between IPv4 and IPv6?", "A logical address for a device on a network. IPv4 is 32-bit with about 4 billion addresses; IPv6 is 128-bit, solves exhaustion and removes the need for NAT."],
  ["Computer Networks", "easy", "What is DNS and how does it work?", "The Domain Name System maps names to IP addresses. A resolver asks root, TLD and authoritative servers, and caches the answer according to TTL."],
  ["Computer Networks", "easy", "What is a MAC address and how does it differ from an IP address?", "A MAC is a hardware address at the data link layer, fixed to the network card and used inside a LAN. An IP is logical, network-layer and changes with the network."],
  ["Computer Networks", "medium", "Compare TCP and UDP. When would you pick UDP?", "TCP is connection-oriented, reliable, ordered, with flow and congestion control. UDP is connectionless and fast with no guarantees; use it for streaming, gaming, DNS and VoIP."],
  ["Computer Networks", "medium", "Explain the TCP three-way handshake and why it is needed.", "Client sends SYN, server replies SYN-ACK, client sends ACK. It synchronizes sequence numbers and confirms both sides can send and receive."],
  ["Computer Networks", "medium", "How does TCP connection termination work?", "Four steps: FIN from one side, ACK, FIN from the other side, ACK. The closing side waits in TIME_WAIT to handle delayed packets."],
  ["Computer Networks", "medium", "Explain TCP flow control and congestion control.", "Flow control uses the receiver's window so the sender does not overwhelm the receiver. Congestion control, with slow start, congestion avoidance and fast retransmit, protects the network."],
  ["Computer Networks", "medium", "What is the difference between HTTP and HTTPS?", "HTTPS is HTTP over TLS, giving encryption, integrity and server authentication via certificates. HTTP sends data in plain text."],
  ["Computer Networks", "medium", "Explain how the TLS handshake works at a high level.", "Client and server agree on versions and ciphers, the server sends its certificate, they exchange keys to derive a shared session key, then encrypt data symmetrically."],
  ["Computer Networks", "medium", "What is NAT and why is it used?", "Network Address Translation maps private IPs to a public IP, saving IPv4 addresses and hiding internal hosts. A table tracks ports for each connection."],
  ["Computer Networks", "medium", "What is ARP and how does it work?", "Address Resolution Protocol finds the MAC for a known IP on the local network by broadcasting a request; the owner replies and the result is cached."],
  ["Computer Networks", "medium", "What is subnetting and what does CIDR notation like /24 mean?", "Subnetting splits a network into smaller ones. /24 means the first 24 bits are the network part, leaving 8 bits for 254 usable hosts."],
  ["Computer Networks", "medium", "Explain the difference between HTTP/1.1, HTTP/2 and HTTP/3.", "HTTP/1.1 uses persistent connections with head-of-line blocking; HTTP/2 multiplexes streams and compresses headers over one TCP connection; HTTP/3 runs over QUIC on UDP and avoids TCP blocking."],
  ["Computer Networks", "medium", "What is DHCP and what steps does it follow?", "It assigns IP addresses automatically. Steps: Discover, Offer, Request, Acknowledge (DORA)."],
  ["Computer Networks", "medium", "What is the difference between GET and POST, and what are common HTTP status codes?", "GET reads, is idempotent and puts data in the URL; POST sends data in the body and changes state. 200 OK, 301 redirect, 400 bad request, 401, 403, 404, 500 server error."],
  ["Computer Networks", "medium", "Explain routing algorithms: distance vector and link state.", "Distance vector (RIP) shares distance tables with neighbours and can suffer count-to-infinity. Link state (OSPF) floods the full topology and runs Dijkstra to compute shortest paths."],
  ["Computer Networks", "hard", "Users report a site is slow only from one region. How do you find the cause?", "Separate DNS, network path and server: check DNS resolution time, traceroute and latency from that region, CDN or edge health, packet loss, and regional server load."],
  ["Computer Networks", "hard", "What is a CDN and how does it improve performance?", "A network of edge servers caches content near users, cutting latency and origin load. It uses DNS or anycast to route to the nearest edge."],
  ["Computer Networks", "hard", "How does a load balancer work and what are common algorithms?", "It spreads requests across servers using round robin, least connections, IP hash or weighted variants, with health checks. It works at layer 4 or layer 7."],
  ["Computer Networks", "hard", "What are sockets and how does client-server communication happen?", "A socket is an endpoint of IP plus port. Server: socket, bind, listen, accept. Client: socket, connect. Both then send and receive."],
  ["Computer Networks", "hard", "What is a firewall and how does it differ from a proxy?", "A firewall filters traffic by rules on IPs, ports and state. A proxy forwards requests on behalf of clients, enabling caching, anonymity and content filtering."],
  ["DBMS & SQL", "easy", "What are ACID properties?", "Atomicity: all or nothing. Consistency: valid state to valid state. Isolation: concurrent transactions do not interfere. Durability: committed data survives crashes."],
  ["DBMS & SQL", "easy", "What is the difference between DBMS and RDBMS?", "An RDBMS stores data in related tables with keys and SQL and enforces integrity; a plain DBMS may store files or hierarchical data without relations."],
  ["DBMS & SQL", "easy", "What are primary key, foreign key and unique key?", "Primary key uniquely identifies rows and cannot be null. Foreign key references a primary key in another table. Unique key enforces uniqueness and can allow one null."],
  ["DBMS & SQL", "easy", "What is the difference between DELETE, TRUNCATE and DROP?", "DELETE removes selected rows and can be rolled back; TRUNCATE removes all rows quickly keeping the structure; DROP removes the table itself."],
  ["DBMS & SQL", "easy", "What is normalization and why is it used?", "Organizing data to reduce redundancy and anomalies by splitting tables according to normal forms, at the cost of more joins."],
  ["DBMS & SQL", "easy", "What is the difference between WHERE and HAVING?", "WHERE filters rows before grouping; HAVING filters groups after aggregation."],
  ["DBMS & SQL", "easy", "What are SQL joins and their types?", "Combine rows from tables: INNER (matches only), LEFT, RIGHT and FULL OUTER (keep unmatched rows), CROSS (all combinations), SELF join."],
  ["DBMS & SQL", "medium", "Explain 1NF, 2NF, 3NF and BCNF.", "1NF: atomic values. 2NF: no partial dependency on part of a composite key. 3NF: no transitive dependency. BCNF: every determinant is a candidate key."],
  ["DBMS & SQL", "medium", "What is an index, and what is the trade-off of adding one?", "An index, often a B+ tree, speeds up reads and lookups but slows writes and uses extra storage. Index columns used in filters, joins and sorting."],
  ["DBMS & SQL", "medium", "What is the difference between clustered and non-clustered indexes?", "A clustered index defines the physical row order, so only one per table. A non-clustered index is a separate structure with pointers to rows."],
  ["DBMS & SQL", "medium", "Explain transaction isolation levels and the problems they prevent.", "Read Uncommitted, Read Committed, Repeatable Read, Serializable. They prevent dirty reads, non-repeatable reads and phantom reads progressively, with more locking or lower concurrency."],
  ["DBMS & SQL", "medium", "What is a deadlock in a database and how is it handled?", "Two transactions wait for each other's locks. The DBMS detects the cycle and aborts one victim; apps avoid it with consistent lock order and short transactions."],
  ["DBMS & SQL", "medium", "What is the difference between SQL and NoSQL databases?", "SQL is relational with fixed schema, joins and ACID. NoSQL offers flexible schemas and horizontal scaling (document, key-value, column, graph), often with eventual consistency."],
  ["DBMS & SQL", "medium", "Explain the CAP theorem.", "A distributed system can guarantee only two of consistency, availability and partition tolerance. Since partitions happen, you choose between consistency and availability."],
  ["DBMS & SQL", "medium", "What is the difference between a view and a materialized view?", "A view is a stored query run each time; a materialized view stores the result physically and must be refreshed, trading freshness for speed."],
  ["DBMS & SQL", "medium", "What are stored procedures and triggers?", "A stored procedure is precompiled SQL logic called by name. A trigger runs automatically on events like insert, update or delete."],
  ["DBMS & SQL", "medium", "Explain GROUP BY with aggregate functions and an example.", "GROUP BY groups rows by column values and aggregates such as COUNT, SUM, AVG, e.g. SELECT dept, AVG(salary) FROM emp GROUP BY dept."],
  ["DBMS & SQL", "medium", "How would you find the second highest salary in a table?", "Use a subquery on MAX below the max, or ORDER BY salary DESC with LIMIT 1 OFFSET 1, or DENSE_RANK() = 2 to handle ties."],
  ["DBMS & SQL", "medium", "What is the difference between INNER JOIN, LEFT JOIN and a subquery?", "INNER keeps only matches, LEFT keeps all left rows with nulls for no match; a subquery nests a query and can be less efficient than a join."],
  ["DBMS & SQL", "medium", "What is concurrency control: locking versus MVCC?", "Locking blocks conflicting access. MVCC keeps multiple versions so readers do not block writers, giving snapshot reads."],
  ["DBMS & SQL", "medium", "What are ER diagrams and cardinalities?", "Entity-Relationship diagrams model entities, attributes and relationships. Cardinality is one-to-one, one-to-many or many-to-many, and many-to-many needs a junction table."],
  ["DBMS & SQL", "hard", "A query got slow after the table grew to 100 million rows. How do you fix it?", "Run EXPLAIN, add or fix indexes, avoid SELECT * and functions on indexed columns, partition, cache, or archive old data."],
  ["DBMS & SQL", "hard", "Explain database sharding and replication.", "Replication copies data to several nodes for availability and read scaling. Sharding splits data across nodes by a key for write scaling, but makes joins and rebalancing harder."],
  ["DBMS & SQL", "hard", "How does a B+ tree index work and why is it used in databases?", "A balanced tree with data in linked leaf nodes; high fan-out keeps height small, so lookups and range scans take few disk reads."],
  ["DBMS & SQL", "hard", "What is write-ahead logging and how does recovery work?", "Changes are written to a log before data pages, so after a crash the DBMS redoes committed work and undoes uncommitted work, giving durability and atomicity."],
  ["Java & DSA", "easy", "What is the difference between an array and an ArrayList in Java?", "An array has fixed size and can hold primitives. ArrayList is a resizable, generic collection of objects with methods like add and remove."],
  ["Java & DSA", "easy", "What is the difference between JDK, JRE and JVM?", "JVM runs bytecode; JRE is JVM plus libraries to run programs; JDK is JRE plus tools like the compiler to develop programs."],
  ["Java & DSA", "easy", "What are the four OOP principles with Java examples?", "Encapsulation, inheritance, polymorphism and abstraction, e.g. private fields with getters, extends, method overriding, interfaces."],
  ["Java & DSA", "easy", "What is the difference between == and equals() in Java?", "== compares references for objects or values for primitives; equals() compares logical content when overridden, as in String."],
  ["Java & DSA", "easy", "How would you check whether a string is a palindrome? Give time and space complexity.", "Use two pointers from both ends moving inward. O(n) time and O(1) space."],
  ["Java & DSA", "easy", "What is the difference between a stack and a queue?", "A stack is LIFO with push and pop at one end; a queue is FIFO with enqueue at the rear and dequeue at the front."],
  ["Java & DSA", "medium", "How does HashMap work internally in Java?", "It hashes the key to a bucket index; collisions use a linked list or tree (Java 8). It resizes when the load factor 0.75 is exceeded. Average get and put are O(1)."],
  ["Java & DSA", "medium", "What is the difference between HashMap, LinkedHashMap, TreeMap and ConcurrentHashMap?", "HashMap is unordered, LinkedHashMap keeps insertion order, TreeMap keeps sorted keys in O(log n), ConcurrentHashMap is thread-safe with fine-grained locking."],
  ["Java & DSA", "medium", "What is the difference between an abstract class and an interface in Java?", "An abstract class can have state and constructors with single inheritance; an interface defines a contract, allows multiple inheritance and default methods."],
  ["Java & DSA", "medium", "Explain Java memory: heap, stack and garbage collection.", "Stack holds method frames and locals per thread; heap holds objects. The garbage collector frees unreachable objects, typically with young and old generations."],
  ["Java & DSA", "medium", "Given an array of integers and a target, find two numbers that add up to the target.", "Use a hash map from value to index: for each number check whether target minus number was seen. O(n) time, O(n) space."],
  ["Java & DSA", "medium", "How do you detect a cycle in a linked list?", "Floyd's algorithm: a slow pointer moves one step and a fast pointer two; if they meet there is a cycle. O(n) time, O(1) space."],
  ["Java & DSA", "medium", "Explain binary search and its complexity.", "Repeatedly halve a sorted array by comparing with the middle. O(log n) time and O(1) space iteratively."],
  ["Java & DSA", "medium", "Compare quick sort, merge sort and heap sort.", "Quick sort averages O(n log n), O(n^2) worst, in place. Merge sort is always O(n log n), stable, needs O(n) extra space. Heap sort is O(n log n), in place, not stable."],
  ["Java & DSA", "medium", "What is the difference between BFS and DFS and when do you use each?", "BFS uses a queue, explores level by level and finds shortest paths in unweighted graphs. DFS uses a stack or recursion, good for cycles, topological sort and connected components."],
  ["Java & DSA", "medium", "What is the difference between checked and unchecked exceptions in Java?", "Checked exceptions must be handled or declared and are verified by the compiler, like IOException. Unchecked extend RuntimeException and indicate programming errors."],
  ["Java & DSA", "medium", "What is multithreading in Java and how do you create threads?", "Running tasks concurrently. Extend Thread, implement Runnable or use ExecutorService; use synchronized, locks or concurrent utilities for safety."],
  ["Java & DSA", "medium", "Explain method overloading versus overriding.", "Overloading: same name, different parameters, resolved at compile time. Overriding: subclass redefines a method, resolved at runtime."],
  ["Java & DSA", "medium", "What is dynamic programming? Explain with the Fibonacci or knapsack problem.", "Solve overlapping subproblems once and store results (memoization or tabulation). Fibonacci drops from exponential to O(n)."],
  ["Java & DSA", "medium", "How would you reverse a linked list?", "Iterate with prev, current and next pointers, flipping each link. O(n) time, O(1) space."],
  ["Java & DSA", "hard", "Find the length of the longest substring without repeating characters.", "Sliding window with a map of last positions; move the left pointer past the previous occurrence. O(n) time."],
  ["Java & DSA", "hard", "Explain the difference between synchronized, volatile and ReentrantLock.", "synchronized gives mutual exclusion and visibility; volatile gives visibility and ordering for one variable only; ReentrantLock adds tryLock, timeouts and fairness."],
  ["Java & DSA", "hard", "How does a priority queue / heap work and where is it used?", "A binary heap stored in an array; insert and remove are O(log n), peek is O(1). Used for top-K, Dijkstra and scheduling."],
  ["Java & DSA", "hard", "What is Dijkstra's algorithm and what is its complexity?", "Finds shortest paths from a source in graphs with non-negative weights using a min-heap. O((V + E) log V)."],
  ["Java & DSA", "hard", "How would you design an LRU cache?", "Combine a HashMap with a doubly linked list so get and put are O(1); move used nodes to the front and evict from the tail. In Java, LinkedHashMap can do this."],
];

export const TECH_BANK: TechQuestion[] = ROWS.map(([topic, level, q, ideal]) => ({ topic, level, q, ideal, hint: HINTS[topic] }));

function shuffle<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Random questions: different topic each time, first one medium. */
export function pickTechnical(count = 8): TechQuestion[] {
  const pool = shuffle(TECH_BANK);
  const picked: TechQuestion[] = [];
  const first = pool.findIndex((item) => item.level === "medium");
  picked.push(...pool.splice(first, 1));
  while (picked.length < count && pool.length) {
    const last = picked[picked.length - 1].topic;
    const index = pool.findIndex((item) => item.topic !== last);
    picked.push(...pool.splice(index === -1 ? 0 : index, 1));
  }
  return picked;
}
