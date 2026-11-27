"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { buildLoginHref } from "@/lib/savedJobs";
import { comparisonKey, toComparisonSnapshot } from "@/lib/savedComparisons";
import { useSavedJobs } from "./savedJobsStore";
import styles from "./SaveJobButton.module.css";

/**
 * 비교 화면의 "비교 저장" 버튼 (자동 저장 없음, 눌렀을 때만)
 * - 저장 전 "비교 저장" → 저장 후 "저장됨" (삭제는 저장함에서)
 * - 같은 공고 조합(A/B/C 순서 무관)이 이미 저장돼 있으면 처음부터 "저장됨"
 * - 비로그인: /login?next=지금 경로 → 비교 선택은 sessionStorage에 있어 로그인 후 그대로 복원
 * - "저장됨"은 확인했을 때의 로그인 세션에서만 유효: 로그아웃하면 바로 지우고, 다시 로그인하면 서버에 다시 묻는다
 */
const NO_STATUS = { key: "", session: -1, saved: false };

export default function SaveComparisonButton({ jobs, active = true }) {
  const router = useRouter();
  const { auth, session } = useSavedJobs([]); // 화면 표시용 로그인 상태 (권한은 서버가 판단)
  const key = comparisonKey((jobs ?? []).map((j) => j?.id));
  const isMember = auth === "member";
  // { key, session, saved } — 지금 조합·지금 로그인 세션에서 확인한 결과만 사용
  const [status, setStatus] = useState(NO_STATUS);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const checked = isMember && status.key === key && status.session === session;
  const saved = checked && status.saved;

  // 로그아웃(비회원)이 되면 이전 사용자의 확인 결과를 메모리에서도 지운다
  if (!isMember && status !== NO_STATUS) setStatus(NO_STATUS);

  // 저장 여부 확인: 비교 화면이 보이고, 로그인 상태이고, 이 세션에서 아직 이 조합을 확인하지 않았을 때 한 번
  useEffect(() => {
    if (!active || !key || !isMember || checked) return undefined;
    let cancelled = false;
    fetch(`/api/saved-comparisons?key=${encodeURIComponent(key)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setStatus({ key, session, saved: Boolean(data.savedId) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active, key, isMember, checked, session]);

  useEffect(() => {
    if (!failed) return undefined;
    const timer = setTimeout(() => setFailed(false), 3000);
    return () => clearTimeout(timer);
  }, [failed]);

  const goLogin = () => {
    router.push(buildLoginHref(`${window.location.pathname}${window.location.search}`));
  };

  const handleClick = async () => {
    if (busy || saved) return;
    if (auth === "guest") {
      goLogin();
      return;
    }
    const snapshot = toComparisonSnapshot(jobs);
    if (!snapshot || !key) {
      setFailed(true);
      return;
    }
    const sessionAtClick = session;
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/saved-comparisons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobs: snapshot.postings }),
      });
      if (res.status === 401) {
        goLogin();
        return;
      }
      if (!res.ok) {
        setFailed(true);
        return;
      }
      setStatus({ key, session: sessionAtClick, saved: true });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (!key) return null;

  return (
    <span className={styles.wrap}>
      <button
        type="button"
        className={`${styles.button} ${styles.head} ${saved ? styles.saved : ""}`}
        aria-pressed={saved}
        aria-label={saved ? "이 비교는 저장됨 (삭제는 저장함에서)" : "지금 비교 저장"}
        disabled={busy}
        onClick={handleClick}
      >
        <svg className={styles.icon} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M3 1.75h6v8.5L6 8.2l-3 2.05z"
            fill={saved ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </svg>
        {saved ? "저장됨" : busy ? "저장 중…" : "비교 저장"}
      </button>
      <span className={styles.status} role="status">
        {failed ? "저장하지 못했어요. 다시 시도해 주세요." : ""}
      </span>
    </span>
  );
}
