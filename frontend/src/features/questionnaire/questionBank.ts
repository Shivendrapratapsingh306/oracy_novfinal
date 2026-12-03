/** Questionnaire bank: B.Tech CSE core subjects as multiple-choice questions, grouped by subject and topic. */
export type Subject = "DSA" | "Java" | "OOPs" | "Computer Networks" | "Operating Systems" | "DBMS";
export interface QuizQuestion { id: number; subject: Subject; topic: string; q: string; options: string[]; answer: number }

const ROWS: [Subject, string, string, string[], number][] = [
  ["DSA", "Arrays & Strings", "What is the time complexity of accessing an element in an array by index?", ["O(1)", "O(log n)", "O(n)", "O(n log n)"], 0],
  ["DSA", "Arrays & Strings", "Which technique finds a pair with a given sum in a SORTED array in O(n)?", ["Two pointers", "Binary tree", "Recursion", "Hashing only"], 0],
  ["DSA", "Arrays & Strings", "Time complexity of inserting at the beginning of an array of n elements?", ["O(n)", "O(1)", "O(log n)", "O(n^2)"], 0],
  ["DSA", "Linked List", "Which algorithm detects a cycle in a linked list using O(1) extra space?", ["Floyd's tortoise and hare", "Dijkstra", "Kruskal", "Binary search"], 0],
  ["DSA", "Linked List", "Deleting a node in a singly linked list when only a pointer to that node is given (not the last node) is done by:", ["Copying the next node's data and deleting the next node", "Deleting it directly", "Reversing the list", "It is impossible"], 0],
  ["DSA", "Linked List", "Which operation is O(1) in a doubly linked list given a pointer to the node?", ["Deleting that node", "Searching a value", "Finding the middle", "Sorting"], 0],
  ["DSA", "Stack & Queue", "A stack follows which order?", ["LIFO", "FIFO", "Random", "Priority"], 0],
  ["DSA", "Stack & Queue", "Which data structure is used to check balanced parentheses?", ["Stack", "Queue", "Heap", "Graph"], 0],
  ["DSA", "Stack & Queue", "A circular queue mainly avoids:", ["Wasted space after dequeues", "Overflow always", "Sorting", "Hashing"], 0],
  ["DSA", "Trees", "In-order traversal of a Binary Search Tree gives:", ["Sorted order", "Reverse order", "Level order", "Random order"], 0],
  ["DSA", "Trees", "Maximum number of nodes in a binary tree of height h (root at height 0)?", ["2^(h+1) - 1", "2h", "h^2", "2^h - 1"], 0],
  ["DSA", "Trees", "Worst-case search time in an unbalanced BST with n nodes?", ["O(n)", "O(log n)", "O(1)", "O(n log n)"], 0],
  ["DSA", "Trees", "Which traversal uses a queue?", ["Level order (BFS)", "In-order", "Pre-order", "Post-order"], 0],
  ["DSA", "Sorting & Searching", "Binary search requires the array to be:", ["Sorted", "Unique", "Of even size", "Of integers only"], 0],
  ["DSA", "Sorting & Searching", "Which sorting algorithm has O(n log n) worst case and is stable?", ["Merge sort", "Quick sort", "Selection sort", "Heap sort"], 0],
  ["DSA", "Sorting & Searching", "Average-case time complexity of quick sort?", ["O(n log n)", "O(n)", "O(n^2)", "O(log n)"], 0],
  ["DSA", "Graphs & Hashing", "Dijkstra's algorithm does NOT work correctly with:", ["Negative edge weights", "Directed graphs", "Dense graphs", "Weighted graphs"], 0],
  ["DSA", "Graphs & Hashing", "Which structure does DFS use (iteratively)?", ["Stack", "Queue", "Heap", "Array only"], 0],
  ["DSA", "Graphs & Hashing", "Average time of insert/search in a good hash table?", ["O(1)", "O(n)", "O(log n)", "O(n log n)"], 0],
  ["DSA", "Graphs & Hashing", "Which technique solves problems with overlapping subproblems and optimal substructure?", ["Dynamic programming", "Greedy only", "Brute force only", "Divide without memo"], 0],
  ["Java", "Basics & JVM", "Which component converts Java bytecode into machine code at runtime?", ["JIT compiler in the JVM", "javac", "JDK", "Linker"], 0],
  ["Java", "Basics & JVM", "Which of these is NOT a primitive type in Java?", ["String", "int", "boolean", "char"], 0],
  ["Java", "Basics & JVM", "Default value of an uninitialised int instance variable?", ["0", "null", "undefined", "-1"], 0],
  ["Java", "Basics & JVM", "What does the 'static' keyword mean for a method?", ["It belongs to the class, not an object", "It cannot return values", "It is private", "It runs once at startup"], 0],
  ["Java", "Basics & JVM", "Which memory area stores objects in Java?", ["Heap", "Stack", "Register", "Method area only"], 0],
  ["Java", "Basics & JVM", "What is the parent class of all classes in Java?", ["Object", "Class", "Main", "Base"], 0],
  ["Java", "Collections", "Which collection does NOT allow duplicate elements?", ["Set", "List", "ArrayList", "LinkedList"], 0],
  ["Java", "Collections", "HashMap allows how many null keys?", ["One", "None", "Two", "Unlimited"], 0],
  ["Java", "Collections", "Which is synchronized (thread-safe) by default?", ["Vector", "ArrayList", "HashMap", "LinkedList"], 0],
  ["Java", "Collections", "Which collection keeps elements sorted by key?", ["TreeMap", "HashMap", "LinkedHashMap", "HashSet"], 0],
  ["Java", "Collections", "The load factor default of HashMap is:", ["0.75", "0.5", "1.0", "0.25"], 0],
  ["Java", "Exceptions & Threads", "Which is a checked exception?", ["IOException", "NullPointerException", "ArithmeticException", "ArrayIndexOutOfBoundsException"], 0],
  ["Java", "Exceptions & Threads", "The 'finally' block is executed:", ["Whether or not an exception occurs", "Only if exception occurs", "Only if no exception", "Never with return"], 0],
  ["Java", "Exceptions & Threads", "Which keyword gives mutual exclusion on a method in Java?", ["synchronized", "volatile", "transient", "final"], 0],
  ["Java", "Exceptions & Threads", "Which interface is used to create a thread without extending Thread?", ["Runnable", "Serializable", "Cloneable", "Comparable"], 0],
  ["Java", "Exceptions & Threads", "What does 'volatile' guarantee?", ["Visibility of changes across threads", "Atomic increments", "Mutual exclusion", "Immutability"], 0],
  ["Java", "Exceptions & Threads", "String in Java is:", ["Immutable", "Mutable", "A primitive", "Thread-unsafe always"], 0],
  ["Java", "Exceptions & Threads", "Which method is the entry point of a Java program?", ["public static void main(String[] args)", "void start()", "public void run()", "static init()"], 0],
  ["OOPs", "Four Pillars", "Wrapping data and methods into a single unit and hiding data is called:", ["Encapsulation", "Inheritance", "Polymorphism", "Abstraction"], 0],
  ["OOPs", "Four Pillars", "Acquiring properties of a parent class in a child class is:", ["Inheritance", "Encapsulation", "Overloading", "Coupling"], 0],
  ["OOPs", "Four Pillars", "Hiding implementation details and showing only essentials is:", ["Abstraction", "Inheritance", "Overriding", "Casting"], 0],
  ["OOPs", "Four Pillars", "One interface, many implementations is the idea of:", ["Polymorphism", "Encapsulation", "Aggregation", "Cohesion"], 0],
  ["OOPs", "Four Pillars", "Which is compile-time polymorphism?", ["Method overloading", "Method overriding", "Virtual functions", "Interfaces only"], 0],
  ["OOPs", "Four Pillars", "Which is runtime polymorphism?", ["Method overriding", "Method overloading", "Operator overloading", "Constructors"], 0],
  ["OOPs", "Classes & Objects", "A constructor's purpose is to:", ["Initialise an object", "Destroy an object", "Copy a class", "Declare a package"], 0],
  ["OOPs", "Classes & Objects", "Which relationship is 'has-a'?", ["Composition/Aggregation", "Inheritance", "Overriding", "Interface"], 0],
  ["OOPs", "Classes & Objects", "An abstract class can:", ["Have both abstract and concrete methods", "Be instantiated", "Only have abstract methods", "Not have constructors"], 0],
  ["OOPs", "Classes & Objects", "An interface in Java can contain (Java 8+):", ["Default and static methods", "Instance variables", "Constructors", "Private fields only"], 0],
  ["OOPs", "Classes & Objects", "Which access modifier makes a member visible only within its own class?", ["private", "protected", "default", "public"], 0],
  ["OOPs", "Classes & Objects", "What is a deep copy?", ["Copies the object and the objects it references", "Copies only references", "Copies only primitives", "Moves the object"], 0],
  ["OOPs", "Design Principles", "In SOLID, 'S' stands for:", ["Single Responsibility Principle", "Single Inheritance Principle", "Static Resolution Principle", "Safe Runtime Principle"], 0],
  ["OOPs", "Design Principles", "High cohesion and low coupling means:", ["Focused classes with few dependencies", "Large classes with many links", "No classes", "Only static methods"], 0],
  ["OOPs", "Design Principles", "Which pattern ensures only one instance of a class?", ["Singleton", "Factory", "Observer", "Adapter"], 0],
  ["OOPs", "Design Principles", "Method overriding requires:", ["Same signature in a subclass", "Different parameter lists", "Static methods", "Different return names"], 0],
  ["OOPs", "Design Principles", "Liskov Substitution Principle says:", ["Subclasses must be usable wherever the parent is expected", "Classes must be open for all changes", "Interfaces must be large", "Objects must be global"], 0],
  ["OOPs", "Design Principles", "The 'this' keyword refers to:", ["The current object", "The parent class", "A static class", "The main method"], 0],
  ["Computer Networks", "Models & Layers", "How many layers does the OSI model have?", ["7", "5", "4", "6"], 0],
  ["Computer Networks", "Models & Layers", "Which layer is responsible for routing packets?", ["Network", "Transport", "Data link", "Session"], 0],
  ["Computer Networks", "Models & Layers", "Which layer provides end-to-end reliability (TCP)?", ["Transport", "Network", "Physical", "Application"], 0],
  ["Computer Networks", "Models & Layers", "MAC addresses operate at which layer?", ["Data link", "Network", "Transport", "Application"], 0],
  ["Computer Networks", "Models & Layers", "Which device works at the Network layer?", ["Router", "Hub", "Repeater", "Switch (basic)"], 0],
  ["Computer Networks", "Protocols", "Which protocol is connectionless?", ["UDP", "TCP", "HTTP", "FTP"], 0],
  ["Computer Networks", "Protocols", "TCP connection setup uses:", ["Three-way handshake", "Two-way handshake", "Four-way handshake only", "No handshake"], 0],
  ["Computer Networks", "Protocols", "DNS translates:", ["Domain names to IP addresses", "IP to MAC", "MAC to IP", "URL to HTML"], 0],
  ["Computer Networks", "Protocols", "Default port of HTTPS?", ["443", "80", "21", "25"], 0],
  ["Computer Networks", "Protocols", "Which protocol resolves an IP address to a MAC address?", ["ARP", "DHCP", "ICMP", "DNS"], 0],
  ["Computer Networks", "Protocols", "Which protocol automatically assigns IP addresses?", ["DHCP", "ARP", "SMTP", "SNMP"], 0],
  ["Computer Networks", "Protocols", "ping uses which protocol?", ["ICMP", "TCP", "UDP", "ARP"], 0],
  ["Computer Networks", "Protocols", "Which protocol is used to send email?", ["SMTP", "POP3", "FTP", "IMAP"], 0],
  ["Computer Networks", "IP Addressing & Security", "How many bits is an IPv4 address?", ["32", "64", "128", "16"], 0],
  ["Computer Networks", "IP Addressing & Security", "Which class does 192.168.1.1 belong to?", ["Class C", "Class A", "Class B", "Class D"], 0],
  ["Computer Networks", "IP Addressing & Security", "NAT is used to:", ["Map private IPs to a public IP", "Encrypt traffic", "Assign MAC addresses", "Compress packets"], 0],
  ["Computer Networks", "IP Addressing & Security", "HTTPS secures traffic using:", ["TLS", "ARP", "RIP", "DHCP"], 0],
  ["Computer Networks", "IP Addressing & Security", "A /24 subnet mask is:", ["255.255.255.0", "255.255.0.0", "255.0.0.0", "255.255.255.255"], 0],
  ["Operating Systems", "Processes & Threads", "A running instance of a program is called a:", ["Process", "Thread pool", "Kernel", "Shell"], 0],
  ["Operating Systems", "Processes & Threads", "Threads of the same process share:", ["Heap and code", "Stack", "Registers", "Program counter"], 0],
  ["Operating Systems", "Processes & Threads", "Which is NOT a process state?", ["Compiling", "Ready", "Running", "Waiting"], 0],
  ["Operating Systems", "Processes & Threads", "A context switch is:", ["Saving one process's state and loading another's", "Starting a program", "Killing a process", "Compiling code"], 0],
  ["Operating Systems", "Processes & Threads", "Which system call creates a new process in Unix?", ["fork()", "exec()", "wait()", "exit()"], 0],
  ["Operating Systems", "CPU Scheduling & Deadlock", "Which scheduling algorithm can cause starvation of long jobs?", ["Shortest Job First", "Round Robin", "FCFS", "None of them"], 0],
  ["Operating Systems", "CPU Scheduling & Deadlock", "Round Robin uses a:", ["Time quantum", "Priority only", "Random choice", "Job length"], 0],
  ["Operating Systems", "CPU Scheduling & Deadlock", "How many conditions must hold for deadlock?", ["4", "2", "3", "5"], 0],
  ["Operating Systems", "CPU Scheduling & Deadlock", "Which is a deadlock necessary condition?", ["Circular wait", "Preemption", "Spooling", "Paging"], 0],
  ["Operating Systems", "CPU Scheduling & Deadlock", "Banker's algorithm is used for:", ["Deadlock avoidance", "Paging", "Scheduling", "Disk access"], 0],
  ["Operating Systems", "CPU Scheduling & Deadlock", "A semaphore is used for:", ["Synchronisation between processes", "Memory allocation", "File storage", "Networking"], 0],
  ["Operating Systems", "Memory Management", "Virtual memory allows:", ["Running programs larger than RAM", "Faster CPU", "More disk", "No paging"], 0],
  ["Operating Systems", "Memory Management", "A page fault occurs when:", ["The needed page is not in main memory", "The disk is full", "The CPU overheats", "A process ends"], 0],
  ["Operating Systems", "Memory Management", "Which page replacement algorithm suffers from Belady's anomaly?", ["FIFO", "LRU", "Optimal", "None"], 0],
  ["Operating Systems", "Memory Management", "Thrashing means:", ["Excessive paging that slows the system", "Fast context switching", "Disk fragmentation", "Cache hits"], 0],
  ["Operating Systems", "Memory Management", "Paging eliminates:", ["External fragmentation", "Internal fragmentation", "Page faults", "Swapping"], 0],
  ["Operating Systems", "Memory Management", "What does the TLB cache?", ["Page table entries", "Disk blocks", "Instructions", "Process IDs"], 0],
  ["Operating Systems", "Memory Management", "A mutex differs from a binary semaphore mainly because it:", ["Has an owner that must release it", "Counts above one", "Works only across machines", "Never blocks"], 0],
  ["DBMS", "Basics & Keys", "Which key uniquely identifies each row in a table?", ["Primary key", "Foreign key", "Candidate non-key", "Alternate index"], 0],
  ["DBMS", "Basics & Keys", "A foreign key:", ["References a primary key in another table", "Is always unique", "Cannot be null ever", "Stores passwords"], 0],
  ["DBMS", "Basics & Keys", "ACID's 'I' stands for:", ["Isolation", "Integrity", "Indexing", "Inheritance"], 0],
  ["DBMS", "Basics & Keys", "Which SQL command removes all rows but keeps the table structure?", ["TRUNCATE", "DROP", "DELETE TABLE", "REMOVE"], 0],
  ["DBMS", "Basics & Keys", "Which language is used to define tables (CREATE, ALTER)?", ["DDL", "DML", "TCL", "DCL"], 0],
  ["DBMS", "Basics & Keys", "Which is a DML command?", ["INSERT", "CREATE", "GRANT", "COMMIT"], 0],
  ["DBMS", "SQL", "Which clause filters groups after GROUP BY?", ["HAVING", "WHERE", "ORDER BY", "LIMIT"], 0],
  ["DBMS", "SQL", "Which join returns all rows from the left table even without a match?", ["LEFT JOIN", "INNER JOIN", "CROSS JOIN", "SELF JOIN only"], 0],
  ["DBMS", "SQL", "Which aggregate counts rows?", ["COUNT()", "SUM()", "MAX()", "AVG()"], 0],
  ["DBMS", "SQL", "What does DISTINCT do?", ["Removes duplicate rows from the result", "Sorts rows", "Deletes rows", "Joins tables"], 0],
  ["DBMS", "SQL", "Which operator checks for a value in a list?", ["IN", "LIKE", "BETWEEN only", "HAVING"], 0],
  ["DBMS", "Normalization & Transactions", "1NF requires that:", ["Each column holds atomic values", "No transitive dependency", "No partial dependency", "Every key is composite"], 0],
  ["DBMS", "Normalization & Transactions", "3NF removes:", ["Transitive dependency", "Atomicity", "Foreign keys", "Indexes"], 0],
  ["DBMS", "Normalization & Transactions", "Which isolation problem is a 'dirty read'?", ["Reading uncommitted data", "Reading old committed data", "Lost update on disk", "Phantom insert"], 0],
  ["DBMS", "Normalization & Transactions", "A deadlock in DBMS occurs when:", ["Transactions wait for each other's locks", "Disk is full", "Index is missing", "Query is slow"], 0],
  ["DBMS", "Normalization & Transactions", "An index mainly improves:", ["Read/search speed", "Write speed", "Storage size", "Normalisation"], 0],
  ["DBMS", "Normalization & Transactions", "The CAP theorem lists:", ["Consistency, Availability, Partition tolerance", "Cache, Atomicity, Performance", "Concurrency, Access, Persistence", "Commit, Abort, Pause"], 0],
  ["DBMS", "Normalization & Transactions", "Which NoSQL type is MongoDB?", ["Document store", "Key-value only", "Graph", "Column family"], 0],
];

export const QUESTION_BANK: QuizQuestion[] = ROWS.map(([subject, topic, q, options, answer], id) => ({ id, subject, topic, q, options, answer }));

export const SUBJECTS: Subject[] = ["DSA", "Java", "OOPs", "Computer Networks", "Operating Systems", "DBMS"];

export function topicsOf(subject: Subject): string[] {
  return Array.from(new Set(QUESTION_BANK.filter((item) => item.subject === subject).map((item) => item.topic)));
}

function shuffle<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Random quiz across all subjects with options shuffled, so the answer is not always the first one. */
export function generateQuiz(count = 10, subject?: Subject): QuizQuestion[] {
  const pool = shuffle(QUESTION_BANK.filter((item) => !subject || item.subject === subject)).slice(0, count);
  return pool.map((item) => {
    const order = shuffle(item.options.map((_, index) => index));
    return { ...item, options: order.map((index) => item.options[index]), answer: order.indexOf(item.answer) };
  });
}
