const ROLE_QUESTIONS: Record<string, Array<{ category: string; question: string; tip: string }>> = {
  "Data Analyst": [
    {
      category: "Technical · SQL & Data Modeling",
      question: "How would you detect and handle missing or corrupted data in a customer dataset before running SQL aggregations?",
      tip: "Focus on detection techniques (NULL counts, distribution checks), imputation strategies, and business impact.",
    },
    {
      category: "Analytical · Problem Solving",
      question: "Walk me through a situation where business stakeholders questioned your dashboard insights. How did you validate and communicate your findings?",
      tip: "Highlight data verification, clear visual presentation, active listening, and building stakeholder confidence.",
    },
    {
      category: "Communication · Business Storytelling",
      question: "How do you translate complex statistical correlations or customer segmentation into concrete recommendations for non-technical leadership?",
      tip: "Emphasize actionable outcomes, executive summaries, and framing data in terms of revenue, retention, and efficiency.",
    },
  ],
  "Python Developer": [
    {
      category: "Language Architecture & Concurrency",
      question: "Can you explain how the Global Interpreter Lock (GIL) affects multithreaded vs multiprocessing applications in Python, and how you select between them?",
      tip: "Explain CPU-bound vs I/O-bound bottlenecks, asyncio for network operations, and ProcessPoolExecutor for compute.",
    },
    {
      category: "API Design & Resiliency",
      question: "How do you design a high-throughput REST or async API (such as FastAPI) to handle database pooling, validation, and structured error responses gracefully?",
      tip: "Mention async database engines, Pydantic schema validation, centralized middleware, and idempotency.",
    },
    {
      category: "Testing & Code Reliability",
      question: "Describe your strategy for writing unit and integration tests with pytest when dealing with external databases and third-party APIs.",
      tip: "Discuss test fixtures, monkeypatching/mocking vs test databases, and verifying boundary/failure cases.",
    },
  ],
  "Software Developer": [
    {
      category: "System Design & Scalability",
      question: "How would you design a resilient notification microservice that delivers millions of real-time notifications without overwhelming downstream providers?",
      tip: "Discuss message queues (Kafka, RabbitMQ), rate-limiting, exponential backoff, dead letter queues, and deduplication.",
    },
    {
      category: "Debugging & Problem Solving",
      question: "Walk me through the most challenging production outage or bug you diagnosed. What was your step-by-step diagnostic process?",
      tip: "Describe initial metric alerts, log correlation, isolating the failing layer, deploying a safe rollback/fix, and the post-mortem.",
    },
    {
      category: "Engineering Best Practices",
      question: "How do you balance shipping features quickly versus refactoring technical debt and maintaining high code quality in a team?",
      tip: "Discuss test coverage, modular codebases, incremental refactoring, and aligning technical debt with business risk.",
    },
  ],
  "Machine Learning Engineer": [
    {
      category: "MLOps & Production Monitoring",
      question: "How do you detect and mitigate data drift and concept drift in a deployed real-time machine learning service?",
      tip: "Discuss statistical drift metrics (PSI, KS-test), monitoring feature inputs, automated alerting, and retraining pipelines.",
    },
    {
      category: "Modeling & Evaluation",
      question: "In an imbalanced classification problem, why is raw accuracy misleading, and how do you evaluate and optimize performance instead?",
      tip: "Cover Precision-Recall curves, F1/PR-AUC, cost-sensitive learning, and resampling techniques.",
    },
  ],
  "Frontend Developer": [
    {
      category: "Performance & Web Vitals",
      question: "What specific strategies do you use to diagnose and fix slow Core Web Vitals (LCP, FID/INP, and CLS) in a modern React / Next.js web application?",
      tip: "Mention code splitting, dynamic imports, image optimization, font display strategies, and minimizing main-thread blocking.",
    },
    {
      category: "State Management & Reactivity",
      question: "How do you decide when to use local component state, React Context, or a server-cache solution like TanStack Query / SWR?",
      tip: "Highlight separation of UI state from remote server state and preventing unnecessary re-renders in deep trees.",
    },
  ],
  "Designer": [
    {
      category: "UX / UI Process & Methodology",
      question: "Can you walk me through your end-to-end design process, from discovery and wireframing to user testing and developer handoff?",
      tip: "Highlight user personas, iterative wireframing, usability testing feedback loops, and Figma design tokens.",
    },
    {
      category: "Cross-Functional Collaboration",
      question: "How do you handle situations where engineering constraints or business deadlines conflict with your ideal design vision?",
      tip: "Focus on pragmatic trade-offs, progressive enhancement, active collaboration with engineers, and phasing out complex interactions.",
    },
    {
      category: "Design Systems & Accessibility",
      question: "Describe your experience working with design systems. How do you ensure high visual consistency and WCAG accessibility standards across products?",
      tip: "Mention atomic design principles, contrast ratios, keyboard navigability, semantic HTML, and documentation.",
    },
  ],
};

const FILLER_WORDS = ["um", "uh", "like", "you know", "actually", "basically", "literally", "sort of", "i mean"];

export function getQuestionsForRole(roleName: string) {
  const normalized = Object.keys(ROLE_QUESTIONS).find(
    (k) => k.toLowerCase() === roleName.trim().toLowerCase()
  );
  if (normalized) return ROLE_QUESTIONS[normalized];

  return [
    {
      category: "Professional Background & Role Fit",
      question: `Why are you interested in this ${roleName || "target"} position, and how does your past experience make you a strong fit?`,
      tip: "Structure your response using the STAR method: Situation, Task, Action, and measurable Result.",
    },
    {
      category: "Problem Solving & Technical Execution",
      question: "Describe a project where you faced unforeseen technical constraints or changing requirements midway. How did you adapt?",
      tip: "Focus on prioritization, communication with team members, and pragmatic trade-offs.",
    },
    {
      category: "Impact & Ownership",
      question: "Tell me about an accomplishment you are most proud of in your career. What was the impact and what did you learn?",
      tip: "Quantify your impact where possible (e.g. speedup, user satisfaction, cost reduction) and share key takeaways.",
    },
  ];
}
