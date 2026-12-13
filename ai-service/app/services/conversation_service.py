from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from app.core.config import get_settings


class ConversationStore:
    """User-isolated persistent storage for AI conversations, messages, quizzes, study plans, and feedback."""

    def __init__(self, state_dir: Optional[Path] = None) -> None:
        self._custom_dir = state_dir
        self._lock = threading.RLock()
        self._cache: dict[str, tuple[float, int, dict[str, Any]]] = {}

    @property
    def base_dir(self) -> Path:
        p = self._custom_dir or get_settings().resolved_state_dir
        p.mkdir(parents=True, exist_ok=True)
        return p

    def _read_map(self, name: str) -> dict[str, Any]:
        path = self.base_dir / name
        if not path.exists():
            self._cache.pop(str(path), None)
            return {}
        stat = path.stat()
        key = str(path)
        cached = self._cache.get(key)
        if cached and cached[0] == stat.st_mtime and cached[1] == stat.st_size:
            return cached[2]
        data = json.loads(path.read_text(encoding="utf-8"))
        self._cache[key] = (stat.st_mtime, stat.st_size, data)
        return data

    def _write_map(self, name: str, payload: dict[str, Any]) -> None:
        path = self.base_dir / name
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        tmp.replace(path)
        stat = path.stat()
        self._cache[str(path)] = (stat.st_mtime, stat.st_size, payload)

    # ---------- Conversations & Messages ----------
    def list_conversations(self, user_id: str, search: str = "", limit: int = 50) -> list[dict[str, Any]]:
        with self._lock:
            convs = self._read_map("conversations.json")
            owned = [c for c in convs.values() if c.get("user_id") == user_id]
            if search.strip():
                q = search.strip().lower()
                owned = [c for c in owned if q in c.get("title", "").lower()]
            # Sort pinned first, then most recently updated
            pinned = sorted([c for c in owned if c.get("pinned")], key=lambda c: c.get("updated_at", ""), reverse=True)
            unpinned = sorted([c for c in owned if not c.get("pinned")], key=lambda c: c.get("updated_at", ""), reverse=True)
            combined = pinned + unpinned
            return combined[:limit] if limit > 0 else combined

    def get_or_create_conversation(self, user_id: str, conversation_id: Optional[str], title_seed: str) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            convs = self._read_map("conversations.json")
            if conversation_id and conversation_id in convs:
                conv = convs[conversation_id]
                if conv.get("user_id") != user_id:
                    raise PermissionError("Cannot access another user's conversation.")
                return conv

            new_id = conversation_id or f"conv-{uuid.uuid4().hex[:12]}"
            clean_title = (title_seed.strip()[:56] + "...") if len(title_seed.strip()) > 56 else (title_seed.strip() or "New Chat")
            conv = {
                "conversation_id": new_id,
                "user_id": user_id,
                "title": clean_title,
                "pinned": False,
                "created_at": now,
                "updated_at": now,
                "messages": [],
            }
            convs[new_id] = conv
            self._write_map("conversations.json", convs)
            return conv

    def append_message(
        self,
        *,
        user_id: str,
        conversation_id: str,
        role: str,
        content: str,
        metadata: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            convs = self._read_map("conversations.json")
            conv = convs.get(conversation_id)
            if not conv or conv.get("user_id") != user_id:
                raise PermissionError("Conversation not found for this account.")
            msg = {
                "message_id": f"msg-{uuid.uuid4().hex[:12]}",
                "role": role,
                "content": content,
                "created_at": now,
                **(metadata or {}),
            }
            conv.setdefault("messages", []).append(msg)
            # Keep bounded local history (last 40 messages) while summarizing older context cleanly
            if len(conv["messages"]) > 40:
                conv["messages"] = conv["messages"][-40:]
            conv["updated_at"] = now
            convs[conversation_id] = conv
            self._write_map("conversations.json", convs)
            return msg

    def get_conversation(self, user_id: str, conversation_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            convs = self._read_map("conversations.json")
            conv = convs.get(conversation_id)
            if conv and conv.get("user_id") == user_id:
                return conv
            return None

    def update_conversation(
        self,
        *,
        user_id: str,
        conversation_id: str,
        title: Optional[str] = None,
        pinned: Optional[bool] = None,
    ) -> Optional[dict[str, Any]]:
        with self._lock:
            convs = self._read_map("conversations.json")
            conv = convs.get(conversation_id)
            if not conv or conv.get("user_id") != user_id:
                return None
            if title is not None and title.strip():
                conv["title"] = title.strip()[:120]
            if pinned is not None:
                conv["pinned"] = pinned
            conv["updated_at"] = datetime.now(timezone.utc).isoformat()
            convs[conversation_id] = conv
            self._write_map("conversations.json", convs)
            return conv

    def delete_conversation(self, user_id: str, conversation_id: str) -> bool:
        with self._lock:
            convs = self._read_map("conversations.json")
            conv = convs.get(conversation_id)
            if not conv or conv.get("user_id") != user_id:
                return False
            del convs[conversation_id]
            self._write_map("conversations.json", convs)
            return True

    def clear_user_history(self, user_id: str) -> int:
        with self._lock:
            convs = self._read_map("conversations.json")
            to_remove = [cid for cid, c in convs.items() if c.get("user_id") == user_id]
            for cid in to_remove:
                del convs[cid]
            self._write_map("conversations.json", convs)
            return len(to_remove)

    # ---------- Feedback ----------
    def record_feedback(self, user_id: str, conversation_id: str, message_id: str, rating: str, comment: Optional[str]) -> dict[str, Any]:
        with self._lock:
            fb = self._read_map("feedback.json")
            fid = f"fb-{uuid.uuid4().hex[:10]}"
            item = {
                "id": fid,
                "user_id": user_id,
                "conversation_id": conversation_id,
                "message_id": message_id,
                "rating": rating,
                "comment": comment,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            fb[fid] = item
            self._write_map("feedback.json", fb)
            return item

    # ---------- Quizzes ----------
    def save_quiz(self, user_id: str, quiz: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            quizzes = self._read_map("quizzes.json")
            quizzes[quiz["quiz_id"]] = {**quiz, "user_id": user_id}
            self._write_map("quizzes.json", quizzes)
            return quizzes[quiz["quiz_id"]]

    def get_quiz(self, user_id: str, quiz_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            quizzes = self._read_map("quizzes.json")
            q = quizzes.get(quiz_id)
            if q and q.get("user_id") == user_id:
                return q
            return None

    def list_quizzes(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            quizzes = self._read_map("quizzes.json")
            items = [q for q in quizzes.values() if q.get("user_id") == user_id]
            items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
            return items

    def save_quiz_attempt(self, user_id: str, attempt: dict[str, Any]) -> None:
        with self._lock:
            attempts = self._read_map("quiz_attempts.json")
            attempts[attempt["attempt_id"]] = {**attempt, "user_id": user_id}
            self._write_map("quiz_attempts.json", attempts)

    def list_quiz_attempts(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            attempts = self._read_map("quiz_attempts.json")
            items = [a for a in attempts.values() if a.get("user_id") == user_id]
            items.sort(key=lambda x: x.get("submitted_at", ""), reverse=True)
            return items

    # ---------- Study Plans ----------
    def save_study_plan(self, user_id: str, plan: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            plans = self._read_map("study_plans.json")
            plans[plan["plan_id"]] = {**plan, "user_id": user_id}
            self._write_map("study_plans.json", plans)
            return plans[plan["plan_id"]]

    def list_study_plans(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            plans = self._read_map("study_plans.json")
            items = [p for p in plans.values() if p.get("user_id") == user_id]
            items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
            return items

    def update_study_task(self, user_id: str, plan_id: str, task_id: str, completed: bool) -> Optional[dict[str, Any]]:
        with self._lock:
            plans = self._read_map("study_plans.json")
            plan = plans.get(plan_id)
            if not plan or plan.get("user_id") != user_id:
                return None
            found = False
            for task in plan.get("tasks", []):
                if task.get("task_id") == task_id:
                    task["completed"] = completed
                    found = True
                    break
            if not found:
                return None
            done_count = sum(1 for t in plan.get("tasks", []) if t.get("completed"))
            total = max(1, len(plan.get("tasks", [])))
            plan["completion_pct"] = round((done_count / total) * 100.0, 1)
            plans[plan_id] = plan
            self._write_map("study_plans.json", plans)
            return plan

    def reset_for_tests(self) -> None:
        with self._lock:
            self._cache.clear()
            for fname in ("conversations.json", "feedback.json", "quizzes.json", "quiz_attempts.json", "study_plans.json"):
                p = self.base_dir / fname
                if p.exists():
                    p.unlink()


conversation_store = ConversationStore()
