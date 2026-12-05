"use client";

import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { CONTACT_EMAIL } from "./contact-config";
import styles from "./contact.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

const rise = (delay = 0) => ({
  initial: { opacity: 0, y: 26 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "0px 0px -70px 0px" },
  transition: { duration: 0.75, ease: EASE, delay },
} as const);

/**
 * Contact us. The form opens the visitor's email app with the message filled in (mailto:), so it needs no
 * server. If you want messages delivered without the visitor's email app, that needs an API route.
 */
export default function Contact() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const subject = encodeURIComponent(`CodeBench enquiry from ${name.trim()}`);
    const body = encodeURIComponent(`${message.trim()}\n\n${name.trim()}\n${email.trim()}`);
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
    setSent(true);
  }

  return (
    <section className={styles.section} id="contact">
      <motion.div className={styles.copy} {...rise()}>
        <p className={styles.eyebrow}>Contact us</p>
        <h2 className={styles.title}>Let&rsquo;s talk about your hiring process</h2>
        <p className={styles.lead}>
          Questions about running assessments with your team, or about how CodeBench works? Send us a note.
        </p>
        <a className={styles.mail} href={`mailto:${CONTACT_EMAIL}`}>
          <span className={styles.mailIcon} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" />
            </svg>
          </span>
          {CONTACT_EMAIL}
        </a>
      </motion.div>

      <motion.form className={styles.card} onSubmit={onSubmit} {...rise(0.12)}>
        <label className={styles.field}>
          <span>Your name</span>
          <input type="text" name="name" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Your email</span>
          <input type="email" name="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Message</span>
          <textarea name="message" rows={5} required value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>

        <button type="submit" className={styles.send}>
          Send message
          <span className={styles.arrow} aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
        </button>
        <p className={styles.hint} role="status">
          {sent ? "Your email app should be opening with the message ready to send." : "This opens your email app with the message filled in."}
        </p>
      </motion.form>
    </section>
  );
}
