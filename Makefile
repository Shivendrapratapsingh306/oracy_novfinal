.PHONY: db-up db-down backend-dev backend-test

db-up:
	docker compose up -d mongo

db-down:
	docker compose down

backend-dev:
	cd backend && python dev.py

backend-test:
	cd backend && python -m pytest
