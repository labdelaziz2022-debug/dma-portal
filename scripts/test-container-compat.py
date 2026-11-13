"""Production gateway smoke with synthetic data; no AD, SQL or trading calls."""
import base64, datetime, hashlib, hmac, json, subprocess, sys, time
image = sys.argv[1] if len(sys.argv) > 1 else 'dma-portal-compat:ci'
session_key, gateway_key = 'container-fixture-session-' + 'a' * 40, 'container-fixture-gateway-' + 'b' * 40
arguments = ['docker', 'run', '-d', '--read-only', '--user', '1001230000:0', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--tmpfs', '/tmp', '--tmpfs', '/data:uid=1001230000,gid=0,mode=0700']
environment = {'SESSION_SIGNING_SECRET': session_key, 'GATEWAY_SIGNING_SECRET': gateway_key, 'ALLOW_DEMO_AUTH': 'false', 'ORDERS_DATA_SOURCE': 'mock', 'TRADE_ANALYSIS_DATA_SOURCE': 'mock', 'STREAM_ANALYSIS_DATA_SOURCE': 'mock', 'ATDL_DATA_SOURCE': 'mock', 'FORCE_CANCEL_POST_ENABLED': 'false'}
for key, value in environment.items(): arguments += ['-e', key + '=' + value]
container = subprocess.check_output(arguments + [image], text=True).strip()
def request(path, role=None, body=None):
    headers = {}
    if role:
        payload = {'aud': 'dma-legacy', 'userId': 'ad-container-fixture', 'email': 'fixture@invalid.test', 'displayName': 'Container fixture', 'role': role, 'desks': ['egypt'], 'canRevealNin': False, 'isSuperAdmin': False, 'issuedAtUtc': datetime.datetime.now(datetime.timezone.utc).isoformat()}
        encoded = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip('=')
        signature = hmac.new(gateway_key.encode(), ('gateway:' + encoded).encode(), hashlib.sha256).hexdigest()
        headers['Authorization'] = 'Bearer gateway_' + encoded + '.' + signature
    options = {'headers': headers}
    if body is not None: options.update(method='PUT', body=json.dumps(body)); headers['Content-Type'] = 'application/json'
    script = "fetch('http://127.0.0.1:4001' + " + json.dumps(path) + ',' + json.dumps(options) + ").then(r=>console.log(r.status)).catch(()=>process.exit(2))"
    return int(subprocess.check_output(['docker', 'exec', container, 'node', '-e', script], text=True, stderr=subprocess.DEVNULL).strip())
try:
    for _ in range(30):
        try:
            if request('/api/health') == 200: break
        except subprocess.CalledProcessError: pass
        time.sleep(.5)
    else: raise RuntimeError('Container startup failed; review the isolated test container.')
    assert request('/api/auth/users') == 403
    assert request('/api/screens/orders') == 401
    # Production Orders deliberately resolves enabled markets through real SQL,
    # even with fixture rows. Exercise identity without pretending SQL is present.
    assert request('/api/auth/me', 'et_member') == 200
    assert request('/api/screens/access-control/role-matrix', 'admin') == 200
    assert request('/api/screens/access-control/role-matrix', 'admin', {'et_member': {'orders': False}}) == 200
    assert request('/api/screens/orders', 'et_member') == 403
    subprocess.check_call(['docker', 'exec', container, 'node', '-e', "if(!require('fs').existsSync('/data/access-control.json'))process.exit(1)"])
    print('Passed: arbitrary-UID/read-only production gateway, demo denial, signed identity, permission enforcement and private-volume ACL persistence.')
except Exception:
    # Isolated fixture only: no production credentials/data are supplied to this container.
    with open('/tmp/dma-container-fixture.log', 'w') as log:
        subprocess.run(['docker', 'logs', container], stdout=log, stderr=subprocess.STDOUT, check=False)
    raise
finally:
    subprocess.run(['docker', 'rm', '-f', container], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
