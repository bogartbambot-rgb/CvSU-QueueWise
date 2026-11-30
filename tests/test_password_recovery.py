from datetime import datetime, timedelta, timezone
import hashlib
import sqlite3
import pytest
from fastapi.testclient import TestClient
from app import create_app
from app.mailer import EmailDeliveryError
from tests.test_email_verification import csrf, payload, verify, PASSWORD

NEW = 'NewQueueWise2026!'

def request_reset(c, email, role):
    return c.post('/api/auth/forgot-password', json={'email':email,'account_type':role}, headers=csrf(c))

def reset(c, token, password=NEW, confirm=None):
    return c.post('/api/auth/reset-password',json={'token':token,'new_password':password,'confirm_password':password if confirm is None else confirm},headers=csrf(c))

def register_verified(c, role='Student', email='student@example.com', number='2026-12345'):
    p=payload(email,number); p['account_type']=role
    assert c.post('/api/auth/register',json=p,headers=csrf(c)).status_code==201
    assert verify(c,c.app.state.email_outbox[-1]['token']).status_code==200

def login(c, role, email, password):
    if role=='Registrar':
        return c.post('/api/auth/login',json={'username':'admin','password':password},headers=csrf(c))
    return c.post('/api/auth/requester-login',json={'account_type':role,'email':email,'password':password},headers=csrf(c))

@pytest.mark.parametrize('role',['Student','Alumni','Registrar'])
def test_recovery_login_and_session_revocation(tmp_path,monkeypatch,role):
    monkeypatch.setenv('QUEUEWISE_ADMIN_PASSWORD',PASSWORD)
    monkeypatch.setenv('QUEUEWISE_ADMIN_RECOVERY_EMAIL','registrar@example.com')
    app=create_app(str(tmp_path/'reset.db'),testing=True)
    email='registrar@example.com' if role=='Registrar' else 'student@example.com'
    with TestClient(app) as c, TestClient(app) as old:
        if role!='Registrar': register_verified(c,role,email)
        assert login(old,role,email,PASSWORD).status_code==200
        before=old.get('/api/bootstrap').json()['user']
        assert request_reset(c,email,role).status_code==200
        item=app.state.email_outbox[-1]; token=item['token']
        assert item['to']==email and item['kind']=='password-reset' and '#reset-password?token=' in item['url']
        with sqlite3.connect(app.state.db_path) as db:
            digest=db.execute('SELECT token_hash FROM password_reset_tokens').fetchone()[0]
            assert digest==hashlib.sha256(token.encode()).hexdigest() and digest!=token
        assert reset(c,token,confirm='Different2026!').status_code==400
        assert reset(c,token,'weak').status_code==400
        assert reset(c,token,PASSWORD).status_code==400
        assert reset(c,token).json()['role']==role
        assert reset(c,token).status_code==400
        endpoint='/api/admin/requests' if role=='Registrar' else '/api/my/requests'
        assert old.get(endpoint).status_code==401
        assert old.get('/api/bootstrap').json()['user'] is None
        assert login(c,role,email,PASSWORD).status_code==401
        assert login(c,role,email,NEW).status_code==200
        assert c.get('/api/bootstrap').json()['user']['id']==before['id']
        assert c.get(endpoint).status_code==200

def test_generic_response_cooldown_and_role_isolation(tmp_path,monkeypatch):
    monkeypatch.delenv('QUEUEWISE_ADMIN_RECOVERY_EMAIL',raising=False)
    with TestClient(create_app(str(tmp_path/'reset.db'),testing=True)) as c:
        register_verified(c); start=len(c.app.state.email_outbox)
        unknown=request_reset(c,'unknown@example.com','Student').json()
        assert request_reset(c,'student@example.com','Alumni').json()==unknown
        assert request_reset(c,'student@example.com','Registrar').json()==unknown
        assert len(c.app.state.email_outbox)==start
        assert request_reset(c,'student@example.com','Student').json()==unknown
        assert request_reset(c,'student@example.com','Student').json()==unknown
        assert len(c.app.state.email_outbox)==start+1
        assert 'token' not in unknown
        assert c.post('/api/auth/forgot-password',json={'email':'student@example.com','account_type':'Student'}).status_code==403

def test_expired_and_superseded_tokens(tmp_path):
    with TestClient(create_app(str(tmp_path/'reset.db'),testing=True)) as c:
        register_verified(c); request_reset(c,'student@example.com','Student'); old=c.app.state.email_outbox[-1]['token']
        with sqlite3.connect(c.app.state.db_path) as db:
            db.execute('UPDATE password_reset_tokens SET expires_at=?,last_sent_at=?',((datetime.now(timezone.utc)-timedelta(seconds=1)).isoformat(),(datetime.now(timezone.utc)-timedelta(minutes=2)).isoformat()))
        assert reset(c,old).status_code==400
        request_reset(c,'student@example.com','Student'); token=c.app.state.email_outbox[-1]['token']
        assert old!=token and reset(c,old).status_code==400 and reset(c,token).status_code==200

def test_unverified_and_delivery_failure(tmp_path,monkeypatch):
    with TestClient(create_app(str(tmp_path/'reset.db'),testing=True)) as c:
        assert c.post('/api/auth/register',json=payload(),headers=csrf(c)).status_code==201
        verification=c.app.state.email_outbox[-1]['token']; request_reset(c,'student@example.com','Student')
        assert len(c.app.state.email_outbox)==1
        assert verify(c,verification).status_code==200
        def fail_delivery(*args,**kwargs): raise EmailDeliveryError('test failure')
        monkeypatch.setattr('app.send_password_reset_email',fail_delivery)
        assert request_reset(c,'student@example.com','Student').status_code==200
        with sqlite3.connect(c.app.state.db_path) as db:
            assert db.execute('SELECT token_hash FROM password_reset_tokens').fetchone()[0] is None
        assert login(c,'Student','student@example.com',PASSWORD).status_code==200

def test_admin_recovery_address_changed_invalidates_token(tmp_path,monkeypatch):
    monkeypatch.setenv('QUEUEWISE_ADMIN_RECOVERY_EMAIL','owner@example.com')
    with TestClient(create_app(str(tmp_path/'reset.db'),testing=True)) as c:
        request_reset(c,'owner@example.com','Registrar'); token=c.app.state.email_outbox[-1]['token']
        monkeypatch.setenv('QUEUEWISE_ADMIN_RECOVERY_EMAIL','newowner@example.com')
        assert reset(c,token).status_code==400

def test_password_reset_gmail_message(monkeypatch):
    import base64, json
    from email import policy
    from email.parser import BytesParser
    from app import mailer
    from tests.test_gmail_mailer_v110 import gmail_env, FakeResponse
    gmail_env(monkeypatch)
    messages=[]
    def mock_urlopen(req, timeout):
        if 'oauth2.googleapis.com/token' in req.full_url:
            return FakeResponse({'access_token':'mock-access-token'})
        msg=BytesParser(policy=policy.default).parsebytes(base64.urlsafe_b64decode(json.loads(req.data)['raw']))
        messages.append(msg)
        return FakeResponse({'id':'mock-message-id'})
    monkeypatch.setattr(mailer,'urlopen',mock_urlopen)
    mailer.send_password_reset_email('student@example.com','Test User','mock-token')
    assert messages[0]['Subject']=='Reset your password — QueueWise'
    assert messages[0]['To']=='student@example.com'
    assert 'https://queuewise.up.railway.app/#reset-password?token=mock-token' in messages[0].get_content()
    assert '30 minutes' in messages[0].get_content()
