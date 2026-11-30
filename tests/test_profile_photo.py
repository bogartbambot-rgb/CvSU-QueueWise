"""Private profile media, migration and password changes across all roles."""
import io
import sqlite3
from PIL import Image
from fastapi.testclient import TestClient
from app import create_app
from tests.test_registration import csrf, register, PASSWORD

PHOTO='/api/profile/photo'

def image_bytes(color='red', size=(900, 600)):
    buffer=io.BytesIO()
    Image.new('RGB', size, color).save(buffer,'PNG')
    return buffer.getvalue()

def staff_login(c, password='CvSU@2026Demo!'):
    return c.post('/api/auth/login',json={'username':'admin','password':password},headers=csrf(c))

def requester_login(c, email, password=PASSWORD):
    return c.post('/api/auth/requester-login',json={'email':email,'password':password},headers=csrf(c))

def upload(c, data):
    return c.put(PHOTO,content=data,headers=csrf(c)|{'Content-Type':'image/png'})

def test_photo_is_private_and_persistent_for_all_roles(tmp_path):
    db=str(tmp_path/'profiles.db')
    app=create_app(db,testing=True)
    with TestClient(app) as admin, TestClient(app) as student, TestClient(app) as alumni, TestClient(app) as guest:
        assert staff_login(admin).status_code==200
        assert register(student).status_code==201
        assert register(alumni, role='Alumni', number='2017-12345', email='alumni@example.com', name='Daniel Reyes').status_code==201
        assert guest.get(PHOTO).status_code==401
        assert upload(guest,image_bytes()).status_code==401
        assert admin.get(PHOTO).status_code==404
        assert admin.put(PHOTO,content=image_bytes()).status_code==403
        assert admin.delete(PHOTO).status_code==403
        expected={}
        for client,color in [(admin,'red'),(student,'green'),(alumni,'blue')]:
            result=upload(client,image_bytes(color)); assert result.status_code==200,result.text
            version=result.json()['photo_version']; assert len(version)==32
            assert client.get('/api/bootstrap').json()['user']['photo_version']==version
            photo=client.get(PHOTO); assert photo.status_code==200
            assert photo.headers['content-type']=='image/jpeg' and photo.headers['cache-control']=='no-store'
            with Image.open(io.BytesIO(photo.content)) as decoded:
                assert decoded.size==(512,341) and decoded.format=='JPEG'
            expected[color]=(version,photo.content)
        assert len({value[1] for value in expected.values()})==3
        assert admin.get(PHOTO).content==expected['red'][1]
        assert student.get(PHOTO).content==expected['green'][1]
        assert alumni.get(PHOTO).content==expected['blue'][1]
        assert student.post('/api/auth/logout',headers=csrf(student)).status_code==200
        assert student.get(PHOTO).status_code==401
        assert requester_login(student,'student@example.com').json()['user']['photo_version']==expected['green'][0]
        assert student.delete(PHOTO,headers=csrf(student)).status_code==200
        assert student.get(PHOTO).status_code==404
        assert alumni.get(PHOTO).content==expected['blue'][1]
    with TestClient(create_app(db,testing=True)) as again:
        assert staff_login(again).json()['user']['photo_version']==expected['red'][0]
        assert again.get(PHOTO).content==expected['red'][1]
        assert requester_login(again,'alumni@example.com').json()['user']['photo_version']==expected['blue'][0]
        assert again.get(PHOTO).content==expected['blue'][1]

def test_photo_rejects_bad_large_and_unsupported_images(tmp_path):
    with TestClient(create_app(str(tmp_path/'invalid.db'),testing=True)) as c:
        assert staff_login(c).status_code==200
        valid=upload(c,image_bytes()); assert valid.status_code==200
        previous=c.get(PHOTO).content
        assert upload(c,b'<svg xmlns="http://www.w3.org/2000/svg"/>').status_code==400
        assert upload(c,b'x'*(5*1024*1024+1)).status_code==413
        assert upload(c,image_bytes(size=(5000,4100))).status_code==400
        assert upload(c,b'').status_code==400
        assert c.get(PHOTO).content==previous

def test_verified_requester_password_change_and_role_isolation(tmp_path):
    with TestClient(create_app(str(tmp_path/'passwords.db'),testing=True)) as c:
        for role,number,email,name in [('Student','2026-12345','student@example.com','Maria Santos'),('Alumni','2018-12345','alumni@example.com','Daniel Reyes')]:
            assert register(c,role=role,number=number,email=email,name=name).status_code==201
            assert upload(c,image_bytes()).status_code==200
            version=c.get('/api/bootstrap').json()['user']['photo_version']
            endpoint='/api/my/change-password'; new='NewSecurePass2026!'
            payload={'current_password':PASSWORD,'new_password':new}
            assert c.post('/api/admin/change-password',json=payload,headers=csrf(c)).status_code==401
            assert c.post(endpoint,json=payload|{'current_password':'Wrong'},headers=csrf(c)).status_code==400
            assert c.post(endpoint,json=payload|{'new_password':'bad'},headers=csrf(c)).status_code==400
            assert c.post(endpoint,json=payload,headers=csrf(c)).status_code==200
            assert c.get(PHOTO).status_code==401
            assert requester_login(c,email).status_code==401
            assert requester_login(c,email,new).json()['user']['photo_version']==version
        assert staff_login(c).status_code==200
        assert c.post('/api/my/change-password',json=payload,headers=csrf(c)).status_code==401

def test_existing_database_profile_migration_keeps_records(tmp_path):
    db=str(tmp_path/'legacy.db')
    app=create_app(db,testing=True)
    with TestClient(app) as c:
        assert register(c).status_code==201
    # Simulate the schema of the previous release without removing any account.
    with sqlite3.connect(db) as conn:
        for table in ('users','portal_users'):
            conn.execute(f'ALTER TABLE {table} DROP COLUMN profile_photo')
            conn.execute(f'ALTER TABLE {table} DROP COLUMN photo_version')
    with TestClient(create_app(db,testing=True)) as c:
        assert staff_login(c).json()['user']['photo_version'] is None
        assert requester_login(c,'student@example.com').json()['user']['photo_version'] is None
        assert upload(c,image_bytes()).status_code==200
