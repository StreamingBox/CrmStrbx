FROM ghcr.io/kevinrivm/nea-agent:2.0.2@sha256:afff9ca086c6acd01e7689f46137bfbc89035ecd71baf1e1c264f1715908716e
USER root
COPY commercial_chassis.py /app/app/commercial_chassis.py
COPY commercial_guard.py /app/app/commercial_guard.py
COPY patch_agent.py test_agent_chassis.py test_commercial_guard.py test_commercial_intents.py test_commercial_flow.py test_platform_profile.py /tmp/strbx-agent-build/
ARG RUN_AGENT_TESTS=true
RUN if [ "$RUN_AGENT_TESTS" = "true" ]; then \
      PYTHONPATH=/app/app python /tmp/strbx-agent-build/test_agent_chassis.py \
      && PYTHONPATH=/app/app python /tmp/strbx-agent-build/test_commercial_guard.py \
      && PYTHONPATH=/app/app python /tmp/strbx-agent-build/test_commercial_intents.py; \
    fi \
    && python /tmp/strbx-agent-build/patch_agent.py \
    && python -c "from pathlib import Path; p=Path('/app/app/commercial_guard.py'); compile(p.read_text(encoding='utf-8'), str(p), 'exec')" \
    && if [ "$RUN_AGENT_TESTS" = "true" ]; then \
         PYTHONPATH=/app python /tmp/strbx-agent-build/test_platform_profile.py \
         && PYTHONPATH=/app python -B /tmp/strbx-agent-build/test_commercial_flow.py; fi \
    && rm -rf /tmp/strbx-agent-build
ARG SOURCE_COMMIT=""
ENV NEA_VERSION=2.0.2-strbx-commercial.19 NEA_BUILD_COMMIT=${SOURCE_COMMIT}
USER 10001:10001
