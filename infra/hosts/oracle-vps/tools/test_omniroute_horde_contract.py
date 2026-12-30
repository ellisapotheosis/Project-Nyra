import unittest
from unittest.mock import Mock
from omniroute_horde_contract import *
class HordeContractTests(unittest.TestCase):
    def setUp(self):
        self.key={**key_contract(MODEL,True),"scopes":["self:usage"]}
        self.fixture={"model":MODEL,"messages":[{"role":"user","content":FIXTURE}],"max_tokens":16,"stream":False}
        self.up=Mock(return_value="infrastructure")
    def test_single_anonymous_target(self):
        lane=MockLane(SETTINGS,[],self.key,self.up)
        self.assertEqual(lane.review("/v1/chat/completions","POST",self.fixture),"infrastructure")
        self.up.assert_called_once_with("https://oai.aihorde.net/v1/chat/completions",{"model":"koboldcpp/Llama-3.2-3B-Instruct","messages":self.fixture["messages"],"max_tokens":16,"stream":False},"0000000000")
        with self.assertRaises(ValueError):lane.review("/v1/chat/completions","POST",self.fixture)
    def test_bad_settings(self):
        for k,v in [("freeAccessPolicy","off"),("excludeTosAvoid",False),("hidePaidModels",False),("requireLogin",False),("cloudEnabled",True)]:
            with self.assertRaises(ValueError):MockLane({**SETTINGS,k:v},[],self.key,self.up).review("/v1/chat/completions","POST",self.fixture)
        self.up.assert_not_called()
    def test_nonempty_connections_and_bad_scope(self):
        for connections,key in [([{"provider":"paid"}],self.key),([],{**self.key,"allowedCombos":["combo/*"]}),([],{**self.key,"allowedModels":["*"]}),([],{**self.key,"scopes":["manage"]})]:
            with self.assertRaises(ValueError):MockLane(SETTINGS,connections,key,self.up).review("/v1/chat/completions","POST",self.fixture)
        self.up.assert_not_called()
    def test_request_denials(self):
        lane=MockLane(SETTINGS,[],self.key,self.up)
        for k,v in [("model","auto"),("model","auto/thrifty"),("provider",{}),("tools",[]),("max_tokens",512),("messages",[{"role":"user","content":"private"}])]:
            with self.assertRaises(ValueError):lane.review("/v1/chat/completions","POST",{**self.fixture,k:v})
        with self.assertRaises(ValueError):lane.review("/api/keys","POST",self.fixture)
        self.up.assert_not_called()
    def test_provider_loss_never_replay(self):
        for failure in [TimeoutError(),ValueError("429"),ValueError("503")]:
            up=Mock(side_effect=failure);lane=MockLane(SETTINGS,[],self.key,up)
            with self.assertRaises(Exception):lane.review("/v1/chat/completions","POST",self.fixture)
            with self.assertRaises(ValueError):lane.review("/v1/chat/completions","POST",self.fixture)
            up.assert_called_once()
    def test_alias_verified(self):
        for m,v in [("auto",True),(MODEL,False)]:
            with self.assertRaises(ValueError):key_contract(m,v)
