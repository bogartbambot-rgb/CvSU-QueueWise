"""Holiday rules are enforced at the API boundary, not just the date picker."""
from datetime import date
import json
import re
from pathlib import Path
import sqlite3
from fastapi.testclient import TestClient
from app import create_app, PH_HOLIDAYS, pickup_holiday_closed
from tests.test_registrar_office_hours_v1126 import csrf, payload, register_student, staff_login


def test_frontend_and_backend_holiday_data_match():
    script = (Path(__file__).resolve().parents[1] / 'app/static/js/app.js').read_text(encoding='utf-8')
    assert json.loads(re.search(r'const PH_HOLIDAYS = Object\.freeze\((\{.*?\})\);', script, re.S)[1]) == PH_HOLIDAYS
    assert pickup_holiday_closed(date(2026, 11, 30))
    assert pickup_holiday_closed(date(2026, 12, 8))
    assert not pickup_holiday_closed(date(2027, 2, 25))
    assert not pickup_holiday_closed(date(2026, 12, 1))


def test_needed_date_still_allowed_but_holiday_pickup_and_reschedule_rejected(tmp_path):
    db = str(tmp_path / 'holiday.db')
    with TestClient(create_app(db, testing=True)) as owner, TestClient(create_app(db, testing=True)) as staff:
        register_student(owner)
        request = owner.post('/api/requests', json=payload(date(2026, 11, 30)), headers=csrf(owner))
        assert request.status_code == 201, request.text
        ref = request.json()['request']['id']
        staff_login(staff)
        assert staff.post(f'/api/admin/requests/{ref}/decision', json={'decision':'approve'}, headers=csrf(staff)).status_code == 200
        url = f'/api/admin/requests/{ref}/schedule'
        for value, name in [('2026-11-30T10:00','Bonifacio Day'),('2026-12-08T10:00','Immaculate Conception'),('2026-11-30T02:00:00+00:00','Bonifacio Day')]:
            result = staff.post(url, json={'pickup_at':value}, headers=csrf(staff))
            assert result.status_code == 400 and name in result.json()['error'], result.text
        assert staff.post(url, json={'pickup_at':'2026-12-01T10:00'}, headers=csrf(staff)).status_code == 200
        with sqlite3.connect(db) as conn:
            conn.execute('UPDATE requests SET pickup_at=? WHERE public_id=?', ('2026-11-19T15:00:00+08:00',ref))
        assert owner.get('/api/my/requests').json()['requests'][0]['status'] == 'Missed Pickup'
        assert owner.post(f'/api/my/requests/{ref}/request-reschedule',json={'reason':'I was unable to collect during my appointment.'},headers=csrf(owner)).status_code == 200
        result = staff.post(url,json={'pickup_at':'2026-12-08T10:00'},headers=csrf(staff))
        assert result.status_code == 400 and 'Immaculate Conception' in result.json()['error']
        # Special working day on Thursday remains valid.
        result = staff.post(url,json={'pickup_at':'2027-02-25T10:00'},headers=csrf(staff))
        assert result.status_code == 200, result.text
        assert owner.get('/api/my/requests').json()['requests'][0]['reschedule_count'] == 1
