/**
 * Free technical question bank (no AI needed): OS, networks, databases, DSA and system design.
 * Questions are shuffled so the same topic never comes twice in a row, starting at medium difficulty.
 */
export type TechTopic = "Operating Systems" | "Computer Networks" | "DBMS & SQL" | "DSA" | "System Design";
export type Level = "easy" | "medium" | "hard";
export interface TechQuestion { topic: TechTopic; level: Level; q: string; hint: string; ideal: string }

export const TECH_BANK: TechQuestion[] = [
  { topic: "Operating Systems", level: "easy", q: "What is the difference between a process and a thread?", hint: "Think about memory: what is shared and what is not.", ideal: "A process has its own address space and resources. Threads live inside a process and share its memory and open files but have their own stack and registers. Threads are cheaper to create and switch, but shared memory needs synchronisation." },
  { topic: "Operating Systems", level: "medium", q: "What is a deadlock, and what four conditions must hold for it to happen?", hint: "Mutual exclusion is one. Think about waiting in a circle.", ideal: "Processes wait forever for each other's resources. It needs mutual exclusion, hold and wait, no preemption and circular wait. Break any one: for example lock ordering removes circular wait." },
  { topic: "Operating Systems", level: "medium", q: "Explain virtual memory and what happens on a page fault.", hint: "The page is not in RAM yet.", ideal: "Virtual memory gives each process its own address space mapped to physical frames through page tables. On a page fault the OS finds the page on disk, loads it into a free frame (evicting another page if needed), updates the page table and restarts the instruction." },
  { topic: "Operating Systems", level: "hard", q: "A server's CPU is low but latency is high and many threads are blocked. How would you investigate?", hint: "Low CPU plus blocked threads points to waiting, not computing.", ideal: "Look for lock contention, I/O waits and thread-pool exhaustion. Check thread dumps, iowait, run queue, disk and network latency, and downstream calls. Fix with finer locks, async I/O, timeouts and bigger or bounded pools." },
  { topic: "Computer Networks", level: "easy", q: "What happens when you type a URL in the browser and press Enter?", hint: "Start with DNS, then the connection.", ideal: "The browser checks its cache, resolves the domain through DNS, opens a TCP connection (and a TLS handshake for HTTPS), sends an HTTP request, the server responds, and the browser parses and renders the page, fetching more resources as needed." },
  { topic: "Computer Networks", level: "medium", q: "Compare TCP and UDP. When would you pick UDP?", hint: "Reliability costs time.", ideal: "TCP is connection-oriented with ordering, retransmission and congestion control. UDP is connectionless and has no guarantees but is faster. Use UDP for real-time traffic like voice, video, games and DNS, where late data is useless." },
  { topic: "Computer Networks", level: "medium", q: "Explain the TCP three-way handshake and why it is needed.", hint: "SYN, then two more steps.", ideal: "Client sends SYN, server replies SYN-ACK, client sends ACK. It confirms both sides can send and receive and agrees on initial sequence numbers, which protects against stale or duplicate connections." },
  { topic: "Computer Networks", level: "hard", q: "Users report a site is slow only from one region. How do you find the cause?", hint: "Separate DNS, network path and the server.", ideal: "Reproduce with traceroute, ping and curl timing (DNS, connect, TLS, first byte). Compare regions, check CDN and edge cache hit rates, DNS routing, packet loss and the origin load. Then fix with CDN, regional replicas or routing changes." },
  { topic: "DBMS & SQL", level: "easy", q: "What are ACID properties?", hint: "Four words: A, C, I, D.", ideal: "Atomicity: all or nothing. Consistency: valid state to valid state. Isolation: concurrent transactions do not see each other's partial work. Durability: committed data survives crashes." },
  { topic: "DBMS & SQL", level: "medium", q: "What is an index, and what is the trade-off of adding one?", hint: "Reads versus writes.", ideal: "An index (often a B-tree) lets the database find rows without scanning the table. It speeds reads on indexed columns but costs storage and slows inserts, updates and deletes. Index columns used in filters, joins and sorting." },
  { topic: "DBMS & SQL", level: "medium", q: "Explain the difference between INNER JOIN, LEFT JOIN and a subquery with an example.", hint: "What happens to rows with no match?", ideal: "INNER JOIN returns only matching rows. LEFT JOIN keeps all left rows and fills NULLs where there is no match. A subquery computes an intermediate result; many can be rewritten as joins, which are often easier for the optimiser." },
  { topic: "DBMS & SQL", level: "hard", q: "A query got slow after the table grew to 100 million rows. How do you fix it?", hint: "Start with the query plan.", ideal: "Run EXPLAIN, look for full scans, add or fix indexes (composite, covering), avoid functions on indexed columns, paginate with keyset instead of OFFSET, and consider partitioning, caching or read replicas." },
  { topic: "DSA", level: "easy", q: "How would you check whether a string is a palindrome? Give time and space complexity.", hint: "Two pointers.", ideal: "Use two pointers from both ends and compare, skipping non-alphanumerics if needed. Time O(n), space O(1). Edge cases: empty string, single character, mixed case." },
  { topic: "DSA", level: "medium", q: "Given an array of integers and a target, find two numbers that add up to the target.", hint: "Remember what you have seen.", ideal: "Use a hash map from value to index. For each number check whether target minus number is already in the map. Time O(n), space O(n). Brute force is O(n squared). Mention duplicates and no-solution cases." },
  { topic: "DSA", level: "medium", q: "How do you detect a cycle in a linked list?", hint: "Two pointers moving at different speeds.", ideal: "Floyd's algorithm: a slow pointer moves one step and a fast pointer two. If they meet there is a cycle. Time O(n), space O(1). A hash set also works with O(n) space." },
  { topic: "DSA", level: "hard", q: "Find the length of the longest substring without repeating characters.", hint: "Sliding window with a map of last positions.", ideal: "Keep a window [left, right] and a map of each character's last index. When a repeat is inside the window, move left past it. Track the max length. Time O(n), space O(min(n, alphabet))." },
  { topic: "System Design", level: "easy", q: "How would you design a URL shortener at a high level?", hint: "Start with the two operations: create and redirect.", ideal: "API to create a short code and redirect. Generate unique codes (counter with base62 or random with collision check), store code to URL in a key-value or SQL store, cache hot links, and use 301 or 302 redirects. Add expiry and analytics later." },
  { topic: "System Design", level: "medium", q: "How would you design a rate limiter for an API?", hint: "Pick an algorithm, then think about many servers.", ideal: "Token bucket or sliding window per user or IP. Keep counters in a fast shared store like Redis with atomic operations and expiry. Return HTTP 429 with Retry-After. Discuss limits per route, distributed consistency and failure behaviour." },
  { topic: "System Design", level: "medium", q: "What is caching, and what problems come with it?", hint: "Think stale data.", ideal: "Caching keeps hot data in fast memory to cut latency and load. Problems: stale data and invalidation, cache stampede, memory cost and consistency. Use TTLs, write-through or cache-aside, and request coalescing." },
  { topic: "System Design", level: "hard", q: "Design a chat application like WhatsApp. What are the main components and bottlenecks?", hint: "Think connections, ordering and offline users.", ideal: "Clients keep WebSocket connections to gateway servers. A message service stores messages, assigns ordering per chat and fans out to recipients. Offline users get push notifications and sync on reconnect. Scale with sharding by chat, presence service, queues and delivery receipts. Bottlenecks: connection count, fan-out for groups and hot chats." },
];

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
