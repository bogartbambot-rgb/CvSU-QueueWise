"""Registrar-only requester avatars: linked accounts, access, changes, and fallback."""
from fastapi.testclient import TestClient
from app import create_app
from tests.test_registration import csrf, register, submit
from tests.test_profile_photo import staff_login, upload, image_bytes, PHOTO


def test_registrar_avatar_access_and_current_photo(tmp_path):
    app = create_app(str(tmp_path/'avatars.db'), testing=True)
    with TestClient(app) as admin, TestClient(app) as student, TestClient(app) as alumni, TestClient(app) as guest:
        assert staff_login(admin).status_code == 200
        assert register(student).status_code == 201
        # Same display name, distinct accounts; never resolve pictures by name.
        assert register(alumni, role='Alumni', number='2017-12345', email='alumni@example.com', name='Maria Santos').status_code == 201
        sid = student.get('/api/bootstrap').json()['user']['id']
        aid = alumni.get('/api/bootstrap').json()['user']['id']
        url = f'/api/admin/requester-photo/{sid}'
        other = f'/api/admin/requester-photo/{aid}'
        version = upload(student, image_bytes('red')).json()['photo_version']
        assert upload(alumni, image_bytes('blue')).status_code == 200
        assert admin.get(url).status_code == 404  # no request yet
        assert admin.get(other).status_code == 404
        rid = submit(student).json()['request']['id']
        second = submit(alumni).json()['request']['id']
        snap = admin.get('/api/admin/requests').json()
        for group in ('requests','priority'):
            row = next(r for r in snap[group] if r['public_id']==rid)
            assert row['portal_user_id']==sid and row['requester_photo_version']==version
            assert 'profile_photo' not in row
        assert admin.get(url).content == student.get(PHOTO).content
        assert admin.get(other).content == alumni.get(PHOTO).content
        assert admin.get(url).content != admin.get(other).content
        assert admin.get(url).headers['cache-control'] == 'no-store'
        for client in (student, alumni, guest):
            for endpoint in (url, other, '/api/admin/requests'):
                assert client.get(endpoint).status_code==401
        assert 'requester_photo_version' not in guest.get(f'/api/track/{rid}').json()['request']
        assert 'requester_photo_version' not in student.get('/api/my/requests').json()['requests'][0]
        replacement = upload(student, image_bytes('green')).json()['photo_version']
        assert replacement != version
        assert admin.get(url).content == student.get(PHOTO).content
        assert student.delete(PHOTO, headers=csrf(student)).status_code == 200
        assert admin.get(url).status_code == 404
        rows={r['public_id']:r for r in admin.get('/api/admin/requests').json()['requests']}
        assert rows[rid]['requester_photo_version'] is None
        assert rows[second]['requester_photo_version'] is not None
        assert admin.get('/api/admin/requester-photo/9999999').status_code==404
        assert admin.post('/api/auth/logout',headers=csrf(admin)).status_code==200
        assert admin.get(other).status_code==401


def test_legacy_request_without_account_has_no_photo_even_if_name_matches(tmp_path):
    app=create_app(str(tmp_path/'legacy.db'),testing=True)
    with TestClient(app) as admin, TestClient(app) as student, TestClient(app) as guest:
        assert staff_login(admin).status_code==200
        assert register(student).status_code==201
        assert upload(student,image_bytes()).status_code==200
        owned=submit(student).json()['request']['id']
        legacy=submit(guest,requester_name='Maria Santos',requester_type='Student',student_number='2026-12345').json()['request']['id']
        rows={r['public_id']:r for r in admin.get('/api/admin/requests').json()['requests']}
        assert rows[owned]['requester_photo_version']
        assert rows[legacy]['portal_user_id'] is None
        assert rows[legacy]['requester_photo_version'] is None
