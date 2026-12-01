"""Regression: accepting a previously processed request starts preparation, not release."""
import sqlite3
import pytest
from fastapi.testclient import TestClient
from app import create_app
from tests.test_v111_multi_decision_schedule import admin, register, submit, decision, schedule, csrf

@pytest.mark.parametrize('role',['Student','Alumni'])
def test_accept_preprocessed_request_and_legacy_status(tmp_path, role):
    db=str(tmp_path/'approve.db')
    with TestClient(create_app(db,testing=True)) as owner, TestClient(create_app(db,testing=True)) as staff:
        register(owner,role=role)
        ref=submit(owner).json()['request']['id']
        assert admin(staff).status_code==200
        assert staff.post('/api/admin/process-next',headers=csrf(staff)).status_code==200
        assert owner.get('/api/my/requests').json()['requests'][0]['status']=='Pending'
        assert decision(staff,ref).status_code==200
        snapshot=staff.get('/api/admin/requests').json()
        record=snapshot['requests'][0]
        assert record['status']=='Processing' and record['decision_at'] and not record['approved_at']
        assert snapshot['stats']['processing']==1 and 'awaiting_approval' not in snapshot['stats']
        assert owner.get('/api/my/requests').json()['requests'][0]['status']=='Processing'
        assert owner.get(f'/api/track/{ref}').json()['request']['status']=='Processing'
        # Old databases may still hold Processed even though a decision was made.
        with sqlite3.connect(db) as conn:
            conn.execute("UPDATE requests SET status='Processed' WHERE public_id=?",(ref,))
        snapshot=staff.get('/api/admin/requests').json()
        assert snapshot['stats']['processing']==1 and 'awaiting_approval' not in snapshot['stats']
        assert owner.get('/api/my/requests').json()['requests'][0]['status']=='Processing'
        assert owner.get(f'/api/track/{ref}').json()['request']['status']=='Processing'
        assert staff.post(f'/api/admin/requests/{ref}/claim',headers=csrf(staff)).status_code==409
        assert schedule(staff,ref).status_code==200
        assert owner.get('/api/my/requests').json()['requests'][0]['status']=='Pickup Scheduled'

@pytest.mark.parametrize('role',['Student','Alumni'])
def test_legacy_review_returns_to_pending_queue_without_losing_history(tmp_path, role):
    db=str(tmp_path/'legacy-review.db')
    from app.storage import add_event, add_notification, connect
    with TestClient(create_app(db,testing=True)) as owner, TestClient(create_app(db,testing=True)) as staff:
        register(owner,role=role)
        ref=submit(owner).json()['request']['id']
        approved=submit(owner).json()['request']['id']
        assert admin(staff).status_code==200
        assert decision(staff,approved).status_code==200
        with connect(db) as conn:
            conn.execute("UPDATE requests SET status='Processed' WHERE public_id IN (?,?)",(ref,approved))
            row=conn.execute('SELECT id FROM requests WHERE public_id=?',(ref,)).fetchone()
            add_event(conn,row['id'],'Awaiting Approval','Registrar processed the request; release requires administrator approval')
            add_notification(conn,'Awaiting approval',f'{ref} was processed; release approval is still required.',ref)
        # Startup migration should preserve the recorded approval and historical events.
        create_app(db,testing=True)
        snap=staff.get('/api/admin/requests').json()
        assert snap['next_id']==ref and snap['stats']['pending']==1 and snap['stats']['processing']==1
        records={r['public_id']:r for r in owner.get('/api/my/requests').json()['requests']}
        assert records[ref]['status']=='Pending' and records[approved]['status']=='Processing'
        assert staff.post('/api/admin/process-next',headers=csrf(staff)).json()['request_id']==ref
        assert staff.post('/api/admin/process-next',headers=csrf(staff)).json()['request_id']==ref
        assert 'Awaiting Approval' not in owner.get('/api/my/notifications').text
        assert 'Awaiting Approval' not in owner.get(f'/api/track/{ref}').text
        assert 'Awaiting approval' not in staff.get('/api/admin/notifications').text
        with connect(db) as conn:
            assert conn.execute("SELECT count(*) FROM request_events WHERE status='Awaiting Approval'").fetchone()[0]==1
        assert decision(staff,ref).status_code==200
        assert staff.post('/api/admin/process-next',headers=csrf(staff)).status_code==409
