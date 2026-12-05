import type { ReactNode } from "react";
import "@/components/landing-v2/landing-theme.css";
import type { PublicUser } from "@/lib/auth/contracts";
import { getProfilePicture } from "@/lib/server/profile-picture";
import TopBar from "./top-bar";
import styles from "./shell.module.css";

/** Slim top-bar shell for the candidate area (replaces the sidebar Portal for these pages). */
export default async function CandidateShell({ user, children }: { user: PublicUser; children: ReactNode }) {
  const picture = await getProfilePicture(user.id);
  return (
    <div className={`cb-landing ${styles.page}`}>
      <TopBar user={user} picture={picture} />
      <main className={styles.content}>
        {children}
      </main>
    </div>
  );
}
