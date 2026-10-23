"use client";

import React, { useState, useRef, useCallback } from "react";
import styles from "./hero-3d.module.css";
import Link from "next/link";

export type ScreenTab = "candidate" | "recruiter" | "ai";

export default function Hero3D() {
  const [activeTab, setActiveTab] = useState<ScreenTab>("candidate");

  // Mouse tilt tracking
  const containerRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 12, ry: -14, rz: 1 });

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;

    // Calculate normalized rotation (-12deg to +12deg)
    const rx = 12 - (y / (rect.height / 2)) * 8;
    const ry = -14 + (x / (rect.width / 2)) * 12;
    setTilt({ rx, ry, rz: (x / rect.width) * 3 });
  }, []);

  const handleMouseLeave = () => {
    setTilt({ rx: 12, ry: -14, rz: 1 });
  };

  return (
    <div
      className={styles.stage}
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <div className={styles.tabSelector} role="tablist" aria-label="3D Interactive Workspace Switcher">
        <button
          role="tab"
          aria-selected={activeTab === "candidate"}
          className={`${styles.tabBtn} ${activeTab === "candidate" ? styles.tabActive : ""}`}
          onClick={() => setActiveTab("candidate")}
        >
          <span className={styles.tabIcon}>💻</span>
          <span className={styles.tabText}>Candidate preview</span>
          <span className={styles.tabPill}>Sample</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === "recruiter"}
          className={`${styles.tabBtn} ${activeTab === "recruiter" ? styles.tabActive : ""}`}
          onClick={() => setActiveTab("recruiter")}
        >
          <span className={styles.tabIcon}>📊</span>
          <span className={styles.tabText}>Recruiter preview</span>
          <span className={styles.tabPill}>Sample</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === "ai"}
          className={`${styles.tabBtn} ${activeTab === "ai" ? styles.tabActive : ""}`}
          onClick={() => setActiveTab("ai")}
        >
          <span className={styles.tabIcon}>✨</span>
          <span className={styles.tabText}>Authoring preview</span>
          <span className={styles.tabPill}>Sample</span>
        </button>
      </div>

      <div className={styles.scene}>
      <div className={styles.ambientLight} />

      <div className={`${styles.floatingCard} ${styles.floatTopLeft}`}>
        <div className={styles.floatDot} />
        <div className={styles.floatContent}>
          <strong>Execution provider</strong>
          <span>Requires a configured Judge0 service</span>
        </div>
      </div>

      <div className={`${styles.floatingCard} ${styles.floatBottomRight}`}>
        <div className={styles.floatIconCheck}>✓</div>
        <div className={styles.floatContent}>
          <strong>Sample-only preview</strong>
          <span>No hidden test data is shown here</span>
        </div>
      </div>

      <div className={`${styles.floatingCard} ${styles.floatTopRight}`}>
        <div className={styles.floatIconAi}>RBAC</div>
        <div className={styles.floatContent}>
          <strong>Role-based access</strong>
          <span>Recruiter workflows require sign-in</span>
        </div>
      </div>

      <div
          className={styles.laptop}
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) rotateZ(${tilt.rz}deg)`,
          }}
        >
          {/* Top Screen Bezel */}
          <div className={styles.screenBezel}>
            <div className={styles.cameraDot} />

            <div className={styles.screenGlass}>
              <div className={styles.screenGloss} />

              <div className={styles.windowHeader}>
                <div className={styles.trafficLights}>
                  <span className={styles.dotClose} />
                  <span className={styles.dotMin} />
                  <span className={styles.dotMax} />
                </div>
                <div className={styles.windowTitle}>
                  <span className={styles.fileIcon}>📄</span>
                  {activeTab === "candidate" && "practice-preview · solution.py"}
                  {activeTab === "recruiter" && "recruiter-portal · sample-review"}
                  {activeTab === "ai" && "assessment-authoring · preview"}
                </div>
                <div className={styles.windowStatus}>
                  <span className={styles.statusLivePulse} />
                  <span>Illustrative preview</span>
                </div>
              </div>

              {activeTab === "candidate" && (
                <div className={styles.ideLayout}>
                  <div className={styles.ideLeftPane}>
                    <div className={styles.problemTag}>
                      <span className={styles.badgeMedium}>MEDIUM</span>
                      <span className={styles.badgeTopic}>Algorithms & HashMaps</span>
                    </div>
                    <h3 className={styles.problemTitle}>01. Two-Sum Pair Optimizer</h3>
                    <p className={styles.problemDesc}>
                      Find pair of distinct indices such that <code>nums[i] + nums[j] == target</code>.
                      Must achieve <strong>O(n)</strong> time complexity without nested loops.
                    </p>
                    <div className={styles.ideExamples}>
                      <div className={styles.exampleItem}>
                        <span className={styles.ioLabel}>INPUT</span>
                        <code>nums = [2, 7, 11, 15], target = 9</code>
                      </div>
                      <div className={styles.exampleItem}>
                        <span className={styles.ioLabel}>OUTPUT</span>
                        <code>[0, 1]</code>
                      </div>
                    </div>
                  </div>

                  <div className={styles.ideRightPane}>
                    <div className={styles.editorToolbar}>
                      <span className={styles.langBadge}>Python · sample code</span>
                      <Link className={styles.simRunBtn} href="/practice">Open Practice IDE →</Link>
                    </div>

                    <pre className={styles.codeSnippet}>
                      <code>
{`def find_target_pair(nums: list[int], target: int) -> list[int]:
    """Finds two indices with sum == target in O(n) time."""
    seen_map: dict[int, int] = {}
    
    for current_index, value in enumerate(nums):
        complement = target - value
        if complement in seen_map:
            return [seen_map[complement], current_index]
        seen_map[value] = current_index
        
    return []  # No solution found`}
                      </code>
                    </pre>

                    <div className={styles.consoleOutput}>
                      <div className={styles.consoleBar}>
                        <span>PREVIEW NOTE</span>
                        <span className={styles.consoleBadge}>NOT EXECUTED</span>
                      </div>
                      <div className={styles.consoleBody}>
                        <span className={styles.termMuted}>Illustrative interface only. Open the Practice IDE to run code through the configured service.</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "recruiter" && (
                <div className={styles.recruiterLayout}>
                  <div className={styles.recruiterHeader}>
                    <div className={styles.candidateBadge}>
                      <div className={styles.candidateAvatar}>AC</div>
                      <div>
                        <h4>Sample candidate</h4>
                        <p>Illustrative preview · no candidate data loaded</p>
                      </div>
                    </div>
                    <div className={styles.scorePill}>
                      <strong>Sample review</strong>
                      <small>Not a real candidate result</small>
                    </div>
                  </div>

                  <div className={styles.rubricGrid}>
                    <div className={styles.rubricCard}>
                      <span className={styles.rubricTitle}>Coding question</span>
                      <div className={styles.rubricBar}>
                        <div className={styles.barFill} style={{ width: "70%" }} />
                      </div>
                      <span className={styles.rubricScore}>Example visualization only</span>
                    </div>

                    <div className={styles.rubricCard}>
                      <span className={styles.rubricTitle}>Multiple-choice question</span>
                      <div className={styles.rubricBar}>
                        <div className={styles.barFill} style={{ width: "45%" }} />
                      </div>
                      <span className={styles.rubricScore}>Example visualization only</span>
                    </div>

                    <div className={styles.rubricCard}>
                      <span className={styles.rubricTitle}>Assessment submission</span>
                      <div className={styles.rubricBar}>
                        <div className={styles.barFill} style={{ width: "80%" }} />
                      </div>
                      <span className={styles.rubricScore}>Example visualization only</span>
                    </div>

                    <div className={styles.rubricCard}>
                      <span className={styles.rubricTitle}>Human review</span>
                      <div className={styles.rubricBar}>
                        <div className={styles.barFill} style={{ width: "60%" }} />
                      </div>
                      <span className={styles.rubricScore}>Example visualization only</span>
                    </div>
                  </div>

                  <div className={styles.aiInsightBox}>
                    <div className={styles.aiTag}>
                      <span>Recruiter workspace</span>
                      <span className={styles.aiBadgeAudit}>Sample preview</span>
                    </div>
                    <p className={styles.aiSummaryText}>
                      This panel is illustrative. Sign in with an authorized recruiter account to see real assessment and candidate data.
                    </p>
                    <div className={styles.recruiterActions}>
                      <Link className={styles.actionApprove} href="/recruiter/assessments">Open recruiter portal</Link>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "ai" && (
                <div className={styles.aiLayout}>
                  <div className={styles.aiPromptBar}>
                    <span className={styles.aiPromptIcon}>⚡</span>
                    <span className={styles.aiPromptText}>
                      Assessment authoring preview · Create and validate question drafts.
                    </span>
                    <span className={styles.aiModelTag}>Sample workflow</span>
                  </div>

                  <div className={styles.draftPreview}>
                    <div className={styles.draftCard}>
                      <h5>1. Create a draft</h5>
                      <p>Start an assessment and configure its duration, questions, and availability.</p>
                      <span className={styles.checkDone}>Recruiter workflow</span>
                    </div>

                    <div className={styles.draftCard}>
                      <h5>2. Author questions</h5>
                      <p>Add coding or multiple-choice questions and configure their examples and tests.</p>
                      <span className={styles.checkDone}>Manual authoring</span>
                    </div>

                    <div className={styles.draftCard}>
                      <h5>3. Validate and publish</h5>
                      <p>Use the configured validation workflow before publishing an assessment version.</p>
                      <span className={styles.checkDone}>Provider required</span>
                    </div>
                  </div>

                  <div className={styles.aiFooterBar}>
                    <span className={styles.policyNotice}>
                      Preview only · status depends on the configured execution provider.
                    </span>
                    <Link className={styles.publishBtn} href="/recruiter/assessments">Open recruiter portal →</Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className={styles.laptopDeck}>
            <div className={styles.deckNotch} />
            <div className={styles.trackpad} />
          </div>
        </div>

        <div className={styles.floorShadow} />
      </div>
    </div>
  );
}
