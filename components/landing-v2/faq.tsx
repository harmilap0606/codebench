"use client";

import { useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import styles from "./faq.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

const FAQS = [
  { q: "What kinds of assessments can I create?", a: "Coding questions and multiple-choice questions. You write them yourself, add test cases to the coding ones, validate the draft, and preview it as a candidate before publishing." },
  { q: "Which languages can candidates use?", a: "Assessment authors can pick up to five of Python, JavaScript, TypeScript, C, C++, C#, Java, Go, Rust, Kotlin, PHP, Swift and SQL, depending on what your execution service is configured for. The Practice IDE is Python and JavaScript." },
  { q: "Where does candidate code run?", a: "On a separate execution service that your deployment is configured with, not on the web app itself. Without that service connected, code cannot be run." },
  { q: "How do invitations work?", a: "You invite candidates by email. Each invitation link works once, and you can resend or revoke it." },
  { q: "What can candidates do outside an assessment?", a: "They can open the Practice IDE: a blank editor to write and run Python or JavaScript with their own input. A fuller practice library is planned but is not available yet." },
  { q: "Does CodeBench use AI to score candidates?", a: "No. AI is only used on the recruiter side, to draft questions from a brief, and you review every draft. Grading runs code against test cases, and candidate source code is not sent to an AI provider." },
  { q: "What happens when I delete an assessment?", a: "It is archived rather than erased. Its invitations, attempts and audit history stay on record." },
];

function Item({ q, a, open, onToggle, index }: { q: string; a: string; open: boolean; onToggle: () => void; index: number }) {
  const id = useId();
  return (
    <motion.div className={styles.item} data-open={open}
      initial={{ opacity: 0, y: 22 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -50px 0px" }}
      transition={{ duration: 0.6, ease: EASE, delay: index * 0.06 }}>
      <button type="button" className={styles.q} aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span>{q}</span>
        <span className={styles.icon} aria-hidden="true">
          <i />
          <motion.i animate={{ scaleY: open ? 0 : 1 }} transition={{ duration: 0.3, ease: EASE }} />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={id} className={styles.answer} role="region"
            initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: EASE }}>
            <p>{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** FAQ accordion, one open at a time. Rows rise in on scroll; the plus turns into a minus when open. */
export default function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className={styles.section} id="faq">
      <div className={styles.head}>
        <p className={styles.eyebrow}>FAQ</p>
        <h2 className={styles.title}>Questions, answered</h2>
        <p className={styles.sub}>The basics of how CodeBench works.</p>
      </div>
      <div className={styles.list}>
        {FAQS.map((f, i) => (
          <Item key={f.q} {...f} index={i} open={open === i} onToggle={() => setOpen(open === i ? null : i)} />
        ))}
      </div>
    </section>
  );
}
