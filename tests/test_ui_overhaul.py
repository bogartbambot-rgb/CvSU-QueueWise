"""UI edition contract: cache, CSP-compatible theme bootstrap and palette contrast."""
import re
from pathlib import Path
from fastapi.testclient import TestClient
from app import create_app

CSS = Path(__file__).parents[1] / 'app/static/css/premium.css'

def luminance(hex_color):
    rgb = [int(hex_color[i:i+2], 16)/255 for i in (1, 3, 5)]
    channels = [c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in rgb]
    return sum(c*w for c,w in zip(channels,(.2126,.7152,.0722)))

def contrast(a,b):
    hi,lo = sorted((luminance(a),luminance(b)),reverse=True)
    return (hi+.05)/(lo+.05)

def test_design_token_text_contrast():
    css=CSS.read_text(encoding="utf-8")
    blocks=re.findall(r':root(?:\[data-theme="dark"\])?\s*\{([^}]+)\}',css)
    assert len(blocks)==2
    for block in blocks:
        tokens=dict(re.findall(r'(--[\w-]+):\s*(#[0-9a-fA-F]{6})(?=\s*;)',block))
        for fg in ('--text','--text-soft','--muted','--green-deep'):
            for bg in ('--surface','--canvas','--input','--green-tint'):
                assert contrast(tokens[fg],tokens[bg]) >= 4.5, (fg,bg)
        for status in ('amber','blue','purple','success','danger','neutral'):
            assert contrast(tokens[f'--{status}-fg'],tokens[f'--{status}-bg']) >= 4.5,status
        assert contrast('#ffffff',tokens['--solid']) >= 4.5

def test_ui_assets_and_pwa_shell(tmp_path):
    with TestClient(create_app(str(tmp_path/'ui.db'),testing=True)) as client:
        html=client.get('/')
        assert html.status_code==200
        assert html.text.index('theme-init.js') < html.text.index('styles.css') < html.text.index('premium.css')
        assert 'class="qw-ambient" aria-hidden="true"' in html.text
        assert "script-src 'self'" in html.headers['content-security-policy']
        worker=client.get('/sw.js').text
        for asset in ('/static/js/theme-init.js?v=1.12.6-ui1','/static/css/premium.css?v=1.12.6-ui1','/static/js/app.js?v=1.12.6-ui1'):
            assert asset in worker
            assert client.get(asset).status_code==200
        assert 'queuewise-shell-v1126-ui1' in worker
        assert "url.pathname.startsWith('/api/')" in worker
        offline=client.get('/offline').text
        assert 'theme-init.js' in offline and 'premium.css' in offline and "You're offline" in offline

def test_motion_and_theme_hooks():
    css=CSS.read_text(encoding="utf-8")
    js=(CSS.parent.parent/'js/app.js').read_text(encoding="utf-8")
    assert 'prefers-reduced-motion:reduce' in css
    assert 'pointer-events:none' in css and 'animation-play-state:paused' in css
    assert "document.addEventListener('visibilitychange', updateAmbientMotion)" in js
    assert "localStorage.setItem('queuewise_theme', actual)" in js
    assert 'syncThemeControls();' in js


