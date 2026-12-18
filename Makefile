# Project Nyra temporary AIO canonical Makefile lives under infra/hosts.
include $(dir $(lastword $(MAKEFILE_LIST)))infra/hosts/Makefile
