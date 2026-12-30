import io
import json
import unittest
import ssl
from unittest.mock import Mock
from urllib.error import HTTPError, URLError

from worker_voice_relay import VoiceRelay, validate_worker_host, candidate_config, NoRedirect

HOST = 'worker.example.ts.net'
KEY = 'a' * 48
WORKER = 'b' * 48
BODY = json.dumps({'model': 'tts-1', 'input': 'synthetic', 'voice': 'af_heart'}).encode()

class Response(io.BytesIO):
    status = 200
    headers = {'Content-Type': 'audio/mpeg'}

class RelayTest(unittest.TestCase):
    def relay(self, side_effect):
        opener = Mock()
        opener.open.side_effect = side_effect
        return VoiceRelay(HOST, KEY, WORKER, opener), opener

    def test_host_is_exact_tailnet_dns(self):
        self.assertEqual(validate_worker_host(HOST), HOST)
        for host in ('https://' + HOST, HOST + '/other', HOST + ':443', 'x@'+HOST, 'localhost', '127.0.0.1', 'x.ts.net', 'x.example.com', 'x..ts.net'):
            with self.subTest(host=host), self.assertRaises(ValueError):
                validate_worker_host(host)

    def test_key_boundary(self):
        relay, opener = self.relay([Response(b'abc')])
        for value in ('', 'Bearer wrong', 'Bearer '+WORKER):
            self.assertFalse(relay.authorized(value))
        self.assertTrue(relay.authorized('Bearer '+KEY))
        opener.open.assert_not_called()

    def test_fixed_primary_and_key(self):
        relay, opener = self.relay([Response(b'abc')])
        self.assertEqual(relay.synthesize(BODY), (200, b'abc', 'audio/mpeg', 'worker-cpu'))
        req=opener.open.call_args.args[0]
        self.assertEqual(req.full_url, 'https://'+HOST+'/voice/v1/audio/speech')
        self.assertEqual(req.headers['Authorization'], 'Bearer '+WORKER)
        self.assertEqual(req.data, BODY)

    def test_transport_failure_falls_back_once(self):
        relay, opener = self.relay([URLError('offline'), Response(b'abc')])
        self.assertEqual(relay.synthesize(BODY)[-1], 'oracle-cpu')
        req=opener.open.call_args.args[0]
        self.assertEqual(req.full_url, 'http://kokoro:8880/v1/audio/speech')
        self.assertEqual(req.headers['Authorization'], 'Bearer '+KEY)
        self.assertEqual(opener.open.call_count, 2)

    def test_auth_and_redirect_fail_closed(self):
        for code in (301, 401, 403, 429):
            relay, opener = self.relay([HTTPError('url', code, '', {}, None)])
            self.assertIn(relay.synthesize(BODY)[0], (401, 403, 429, 502))
            self.assertEqual(opener.open.call_count, 1)

    def test_503_falls_back_but_bad_tls_never_does(self):
        relay, opener = self.relay([HTTPError('url', 503, '', {}, None), Response(b'abc')])
        self.assertEqual(relay.synthesize(BODY)[-1], 'oracle-cpu')
        self.assertEqual(opener.open.call_count, 2)
        relay, opener = self.relay([URLError(ssl.SSLCertVerificationError('invalid cert'))])
        self.assertEqual(relay.synthesize(BODY)[0], 502)
        self.assertEqual(opener.open.call_count, 1)
        self.assertIsNone(NoRedirect().redirect_request(None, None, 302, None, None, 'https://other.example'))

    def test_busy_and_oversize_fail_before_upstream(self):
        relay, opener = self.relay([])
        self.assertTrue(relay.lock.acquire(False))
        try:
            self.assertEqual(relay.synthesize(BODY)[0], 503)
        finally:
            relay.lock.release()
        self.assertEqual(relay.synthesize(b'x' * 32769)[0], 400)
        opener.open.assert_not_called()

    def test_same_or_malformed_keys_rejected(self):
        for left,right in [(KEY,KEY), ('short',WORKER), (KEY,WORKER+'\n')]:
            with self.assertRaises(ValueError):
                VoiceRelay(HOST,left,right)

    def test_bad_payload_never_reaches_upstream(self):
        relay, opener = self.relay([])
        for data in (b'{}', b'{"model":"paid","input":"x"}', b'{"model":"tts-1","input":"x","api_base":"https://foo"}', b'{"model":"tts-1","input":"x","stream":true}', b'{"model":"tts-1","input":"x","provider":"openai"}'):
            self.assertEqual(relay.synthesize(data)[0], 400)
        opener.open.assert_not_called()

    def test_bad_audio_no_fallback(self):
        response=Response(b'abc')
        response.headers={'Content-Type':'application/json'}
        relay, opener=self.relay([response])
        self.assertEqual(relay.synthesize(BODY)[0], 502)
        self.assertEqual(opener.open.call_count, 1)

    def test_config_retargets_only_voice(self):
        src={'model_list':[{'model_name':'nyra-local','litellm_params':{'api_base':'https://example.ts.net'}},{'model_name':'nyra-voice-tts','litellm_params':{'model':'openai/tts-1','api_base':'http://kokoro:8880/v1','timeout':30}}], 'router_settings':{'num_retries':0}}
        result=candidate_config(src)
        self.assertEqual(result['model_list'][0], src['model_list'][0])
        self.assertEqual(result['router_settings'],src['router_settings'])
        self.assertEqual(result['model_list'][1]['litellm_params']['api_base'],'http://nyra-worker-voice-relay:8080/v1')
        self.assertEqual(src['model_list'][1]['litellm_params']['api_base'],'http://kokoro:8880/v1')
        with self.assertRaises(ValueError): candidate_config(result)
