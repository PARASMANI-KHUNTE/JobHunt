#!/usr/bin/env python3
"""
Smoke tests for Celery app configuration and task definitions.
"""

import os
import sys
import unittest

AGENTS_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'src'))
SERVICES_AGENTS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
for path in (SERVICES_AGENTS_DIR, AGENTS_ROOT):
    if path not in sys.path:
        sys.path.insert(0, path)

from src.celery_app.celery import celery_app  # noqa: E402
from src.celery_app.tasks import (  # noqa: E402
    funding_scout,
    company_investigator,
    job_hunter,
    job_evaluator,
    contact_finder,
    outreach_assistant,
    follow_up_reminder_sweep,
    full_pipeline,
)


class TestCeleryTasks(unittest.TestCase):

    def test_celery_app_routes_and_beat_schedule(self):
        self.assertEqual(celery_app.main, "jobhunt_agents")
        routes = celery_app.conf.task_routes or {}
        for task_name in (
            "agents.funding_scout",
            "agents.company_investigator",
            "agents.job_hunter",
            "agents.job_evaluator",
            "agents.contact_finder",
            "agents.outreach_assistant",
            "agents.full_pipeline",
        ):
            self.assertIn(task_name, routes)

        beat = celery_app.conf.beat_schedule or {}
        self.assertIn("funding-scout-daily", beat)
        self.assertIn("job-hunter-frequent", beat)
        self.assertIn("follow-up-reminder-sweep", beat)

    def test_funding_scout_and_job_evaluator_tasks_run_synchronously(self):
        scout_res = funding_scout.run(
            {
                "sources_checked": 1,
                "companies": [
                    {"name": "Acme", "website": "https://www.acme.dev/careers", "round_type": "Series A"}
                ],
            }
        )
        self.assertEqual(scout_res["status"], "COMPLETED")
        self.assertEqual(scout_res["output"]["companies_processed"], 1)
        self.assertEqual(scout_res["output"]["normalized_candidates"][0]["domain"], "acme.dev")

        eval_res = job_evaluator.run(
            {
                "job_id": "j-1",
                "job": {
                    "id": "j-1",
                    "title": "Backend Engineer",
                    "description": "Python and FastAPI",
                    "work_mode": "REMOTE",
                    "experience_min": 1,
                },
                "candidate_skills": ["Python", "FastAPI"],
                "preferences": {"remote_only": False, "maximum_experience": 3},
            }
        )
        self.assertEqual(eval_res["status"], "COMPLETED")
        self.assertIsNotNone(eval_res["output"]["evaluation"])
        self.assertEqual(eval_res["output"]["evaluation"]["decision"], "QUALIFIED")

    def test_all_task_symbols_registered(self):
        for task_fn in (
            funding_scout,
            company_investigator,
            job_hunter,
            job_evaluator,
            contact_finder,
            outreach_assistant,
            follow_up_reminder_sweep,
            full_pipeline,
        ):
            self.assertTrue(callable(task_fn.run))

    def test_follow_up_reminder_sweep_task(self):
        res = follow_up_reminder_sweep.run(
            {
                "now_iso": "2026-11-10T00:00:00Z",
                "applications": [
                    {"id": "a1", "status": "APPLIED", "follow_up_at": "2026-11-09T00:00:00Z"},
                    {"id": "a2", "status": "REJECTED", "follow_up_at": "2026-11-09T00:00:00Z"},
                    {"id": "a3", "status": "INTERVIEWING", "follow_up_at": "2026-11-12T00:00:00Z"},
                ],
            }
        )
        self.assertEqual(res["output"]["due_count"], 1)
        self.assertEqual(res["output"]["due_application_ids"], ["a1"])


if __name__ == "__main__":
    unittest.main()
