"use client";

import { useId, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CONTACT_EMAIL } from "@/components/landing-v2/contact-config";
import styles from "./faq-contact.module.css";

const FAQS = [
  {
    q: "How does a candidate move from practice to getting hired?",
    a: "Candidates can start immediately in the free Practice IDE to write and run Python or JavaScript with custom input and saved drafts. When an organization sends an assessment invitation, candidates complete the timed exam in the same familiar workspace and their verified test results go directly to the hiring team.",
  },
  {
    q: "Which programming languages are supported?",
    a: "Assessment authors can select up to five of Python, JavaScript, TypeScript, C, C++, C#, Java, Go, Rust, Kotlin, PHP, Swift, and SQL depending on the configured execution runner. The free Practice IDE supports Python and JavaScript out of the box.",
  },
  {
    q: "Does CodeBench use AI to grade candidate submissions?",
    a: "No. Candidate source code is never sent to an AI provider for scoring. Grading executes code deterministically inside an isolated runner service against explicit public and hidden test cases.",
  },
  {
    q: "What kinds of assessments can engineering teams create?",
    a: "Recruiters and hiring managers can combine coding challenges, multiple-choice questions, and multi-file project assessments with an interactive terminal, validate drafts, and preview the exact candidate experience before publishing.",
  },
  {
    q: "How do single-use invitations work?",
    a: "Teams invite candidates by email with single-use links that can be resent or revoked at any time. Published assessment versions stay immutable so every candidate receives an identical evaluation.",
  },
];

function FaqRow({
  q,
  a,
  open,
  onToggle,
}: {
  q: string;
  a: string;
  open: boolean;
  onToggle: () => void;
}) {
  const id = useId();

  return (
    <div className={`${styles.item} ${open ? styles.itemOpen : ""}`}>
      <button
        type="button"
        className={styles.qBtn}
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
      >
        <span>{q}</span>
        <span className={`${styles.plusMark} ${open ? styles.plusMarkOpen : ""}`} aria-hidden="true">
          +
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            role="region"
            className={styles.answerMotion}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className={styles.answerWrap}>
              <p className={styles.answer}>{a}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function FaqContact() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (!trimmedName) {
      setError("Please enter your name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (trimmedMessage.length < 10) {
      setError("Please include a short message (at least 10 characters).");
      return;
    }

    const subject = encodeURIComponent(`CodeBench enquiry from ${trimmedName}`);
    const body = encodeURIComponent(`${trimmedMessage}\n\n${trimmedName}\n${trimmedEmail}`);
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
    setSent(true);
  }

  return (
    <>
      <section className={styles.faqSection} id="faq">
        <div className={styles.inner}>
          <div className={styles.faqGrid}>
            <div className={styles.stickyHead}>
              <p className={styles.kicker}>FAQ</p>
              <h2 className={styles.title}>CLEAR ANSWERS BEFORE YOU BEGIN</h2>
              <p className={styles.sub}>
                How CodeBench handles execution, grading transparency, invitations, and candidate practice.
              </p>
            </div>

            <div className={styles.list}>
              {FAQS.map((item, idx) => (
                <FaqRow
                  key={item.q}
                  q={item.q}
                  a={item.a}
                  open={openIdx === idx}
                  onToggle={() => setOpenIdx(openIdx === idx ? null : idx)}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.contactSection} id="contact">
        <div className={styles.inner}>
          <div className={styles.contactGrid}>
            <div>
              <p className={styles.kicker}>CONTACT</p>
              <h2 className={styles.title}>TALK WITH US ABOUT YOUR WORKFLOW</h2>
              <p className={styles.sub}>
                Planning a technical assessment rollout for your engineering team or setting up execution runners? Send us a direct note.
              </p>

              <div className={styles.contactMeta}>
                <span className={styles.metaLabel}>DIRECT EMAIL</span>
                <a href={`mailto:${CONTACT_EMAIL}`} className={styles.emailLink}>
                  {CONTACT_EMAIL}
                </a>
              </div>
            </div>

            <form className={styles.formCard} onSubmit={handleSubmit} noValidate>
              <div className={styles.fieldRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Your name</span>
                  <input
                    type="text"
                    name="name"
                    autoComplete="name"
                    placeholder="Priya Nair"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={styles.input}
                  />
                </label>

                <label className={styles.field}>
                  <span className={styles.label}>Work or personal email</span>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    placeholder="priya@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={styles.input}
                  />
                </label>
              </div>

              <label className={styles.field}>
                <span className={styles.label}>How can we help?</span>
                <textarea
                  name="message"
                  rows={4}
                  placeholder="Tell us about your team size, languages, or assessment goals..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className={styles.textarea}
                />
              </label>

              {error && (
                <p className={styles.errorMsg} role="alert">
                  {error}
                </p>
              )}

              <button type="submit" className={styles.submitBtn}>
                <span>Send message</span>
                <span aria-hidden="true">&gt;</span>
              </button>

              <p
                className={`${styles.statusNote} ${sent ? styles.statusSuccess : ""}`}
                role="status"
              >
                {sent
                  ? "Your email client is opening with your message pre-filled."
                  : "Opens your default email client with your note pre-filled."}
              </p>
            </form>
          </div>
        </div>
      </section>
    </>
  );
}
