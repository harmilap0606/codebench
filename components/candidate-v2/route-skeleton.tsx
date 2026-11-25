import "@/components/landing-v2/landing-theme.css";
import styles from "./route-skeleton.module.css";

export default function RouteSkeleton() {
  return (
    <div className={`cb-landing ${styles.page}`} aria-busy="true" aria-label="Loading page">
      <div className={styles.topBar} />
      <div className={styles.container}>
        <div className={`${styles.shimmer} ${styles.eyebrow}`} />
        <div className={`${styles.shimmer} ${styles.title}`} />
        <div className={`${styles.shimmer} ${styles.sub}`} />
        <div className={styles.kpiGrid}>
          <div className={`${styles.shimmer} ${styles.kpiCard}`} />
          <div className={`${styles.shimmer} ${styles.kpiCard}`} />
          <div className={`${styles.shimmer} ${styles.kpiCard}`} />
          <div className={`${styles.shimmer} ${styles.kpiCard}`} />
        </div>
        <div className={styles.cardGrid}>
          <div className={`${styles.shimmer} ${styles.card}`} />
          <div className={`${styles.shimmer} ${styles.card}`} />
        </div>
      </div>
    </div>
  );
}
