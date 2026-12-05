/**
 * Real user testimonials shown on the landing page (Testimonials.tsx).
 *
 * Add, remove or edit entries here. Rules:
 *  - `feedback` must be the person's own words, copied exactly. Entries with an empty `feedback` are NOT shown.
 *  - `image` is a square photo in /public/testimonials (320x320 WebP works well).
 *  - Set `verified: true` only when you have actually confirmed the person used ORACY and wrote this feedback.
 */
export interface Testimonial {
  /** Path under /public, e.g. "/testimonials/name.webp". */
  image: string;
  name: string;
  feedback: string;
  /** Optional, e.g. "B.Tech CSE, GLA University". */
  role?: string;
  /** Show the "Verified user" label. Only when genuinely verified. */
  verified?: boolean;
}

export const TESTIMONIALS: Testimonial[] = [
  {
    image: "/testimonials/shivendra-pratap-singh.webp",
    name: "Shivendra Pratap Singh",
    feedback: "I used to get nervous while answering interview questions. Practising regularly helped me structure my thoughts, communicate clearly, and become more comfortable speaking."
  },
  {
    image: "/testimonials/sanvi-jain.webp",
    name: "Sanvi Jain",
    feedback: "The mock interviews helped me identify gaps in my technical knowledge and improve how I explain my answers. I feel much more confident facing coding interviews now."
  },
  {
    image: "/testimonials/shivansh-tiwari.webp",
    name: "Shivansh Tiwari",
    feedback: "What I liked most was getting feedback after every practice session. It helped me notice my speaking habits, improve my responses, and track my interview preparation progress."
  },
];
