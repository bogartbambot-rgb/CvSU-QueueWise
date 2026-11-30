"""Regression checks for the v1.12.6 UI/UX overhaul layer."""
from fastapi.testclient import TestClient
from app import create_app


def test_ui_overhaul_assets_dark_mode_and_csp_compliance(tmp_path):
    with TestClient(create_app(str(tmp_path / 'ui-overhaul.db'), testing=True)) as client:
        html = client.get('/').text
        css = client.get('/static/css/ui-overhaul.css')
        theme_init = client.get('/static/js/theme-init.js')
        js = client.get('/static/js/app.js').text
        sw = client.get('/sw.js').text
        offline = client.get('/offline').text

        assert css.status_code == 200
        assert theme_init.status_code == 200
        assert '/static/css/ui-overhaul.css?v=1.12.6' in html
        assert '/static/js/theme-init.js?v=1.12.6' in html
        assert '<script>' not in html  # CSP script-src 'self' forbids inline scripts
        assert 'class="qw-live-bg"' in html
        assert 'prefers-reduced-motion: reduce' in css.text
        assert ':root[data-theme="dark"]' in css.text
        assert '::view-transition-new(root)' in css.text
        assert 'startViewTransition' in js
        assert 'initLiveBackground' in js
        assert 'visibilitychange' in js
        assert '/static/css/ui-overhaul.css' in sw
        assert '/static/js/theme-init.js' in sw
        assert 'prefers-color-scheme:dark' in offline
