"""Authentication using the existing database and email test outbox."""
import pytest
from fastapi.testclient import TestClient
from app import create_app
from tests.test_password_recovery import register_verified, reset, NEW
from tests.test_email_verification import csrf, payload, PASSWORD


def sign_in(c, identifier, password=PASSWORD, **extra):
    return c.post('/api/auth/unified-login', json={'identifier': identifier, 'password':password, **extra}, headers=csrf(c))


def recover(c, identifier):
    return c.post('/api/auth/forgot-password',json={'identifier':identifier},headers=csrf(c))


@pytest.mark.parametrize('role', ['Student','Alumni','Registrar'])
def test_unified_login_recovery_and_authorization(tmp_path, monkeypatch, role):
    monkeypatch.setenv('QUEUEWISE_ADMIN_PASSWORD', PASSWORD)
    monkeypatch.setenv('QUEUEWISE_ADMIN_RECOVERY_EMAIL','owner@example.com')
    app=create_app(str(tmp_path/'unified.db'),testing=True)
    identifier='admin' if role=='Registrar' else 'user@example.com'
    with TestClient(app) as c, TestClient(app) as old:
        if role!='Registrar': register_verified(c, role, identifier)
        assert sign_in(c,identifier,'wrong-password').status_code==401
        assert sign_in(c,'missing@example.com').status_code==401
        assert c.post('/api/auth/unified-login',json={'identifier':identifier,'password':PASSWORD}).status_code==403
        res=sign_in(old,'  '+identifier.upper()+'  ', role='Registrar' if role!='Registrar' else 'Student')
        assert res.status_code==200 and res.json()['user']['role']==role
        identity=res.json()['user']['id']
        assert old.get('/api/bootstrap').json()['user']['role']==role
        own='/api/admin/requests' if role=='Registrar' else '/api/my/requests'
        other='/api/my/requests' if role=='Registrar' else '/api/admin/requests'
        assert old.get(own).status_code==200
        assert old.get(other).status_code==401
        assert recover(c,identifier).status_code==200
        msg=app.state.email_outbox[-1]
        assert msg['to']==('owner@example.com' if role=='Registrar' else identifier)
        assert reset(c,msg['token']).json()['role']==role
        assert old.get(own).status_code==401
        assert sign_in(c,identifier).status_code==401
        res=sign_in(c,identifier,NEW)
        assert res.status_code==200 and res.json()['user']['id']==identity
        assert res.json()['user']['role']==role
        assert c.post('/api/auth/logout',headers=csrf(c)).status_code==200
        assert c.get(own).status_code==401


def test_unverified_user_and_unknown_recovery(tmp_path, monkeypatch):
    monkeypatch.delenv('QUEUEWISE_ADMIN_RECOVERY_EMAIL',raising=False)
    with TestClient(create_app(str(tmp_path/'unverified.db'),testing=True)) as c:
        assert c.post('/api/auth/register',json=payload(),headers=csrf(c)).status_code==201
        assert sign_in(c,'student@example.com').status_code==403
        assert c.get('/api/bootstrap').json()['user'] is None
        count=len(c.app.state.email_outbox)
        expected=recover(c,'notfound@example.com').json()
        assert recover(c,'student@example.com').json()==expected
        assert recover(c,'admin').json()==expected
        assert len(c.app.state.email_outbox)==count


def test_recovery_collision_uses_username_for_registrar(tmp_path,monkeypatch):
    monkeypatch.setenv('QUEUEWISE_ADMIN_PASSWORD',PASSWORD)
    monkeypatch.setenv('QUEUEWISE_ADMIN_RECOVERY_EMAIL','shared@example.com')
    with TestClient(create_app(str(tmp_path/'collision.db'),testing=True)) as c:
        register_verified(c,'Alumni','shared@example.com')
        assert recover(c,'shared@example.com').status_code==200
        portal_token=c.app.state.email_outbox[-1]['token']
        assert recover(c,'admin').status_code==200
        staff_token=c.app.state.email_outbox[-1]['token']
        assert staff_token!=portal_token
        assert reset(c,portal_token).json()['role']=='Alumni'
        assert sign_in(c,'admin').json()['user']['role']=='Registrar'
        assert reset(c,staff_token).json()['role']=='Registrar'
        assert sign_in(c,'admin',NEW).json()['user']['role']=='Registrar'
        assert sign_in(c,'shared@example.com',NEW).json()['user']['role']=='Alumni'


def test_registrar_email_recovery_when_unambiguous(tmp_path,monkeypatch):
    monkeypatch.setenv('QUEUEWISE_ADMIN_RECOVERY_EMAIL','owner@example.com')
    with TestClient(create_app(str(tmp_path/'owner.db'),testing=True)) as c:
        assert recover(c,'owner@example.com').status_code==200
        assert c.app.state.email_outbox[-1]['to']=='owner@example.com'
        assert reset(c,c.app.state.email_outbox[-1]['token']).json()['role']=='Registrar'
        assert sign_in(c,'admin',NEW).json()['user']['role']=='Registrar'
