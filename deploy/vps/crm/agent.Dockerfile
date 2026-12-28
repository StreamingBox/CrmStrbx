FROM ghcr.io/kevinrivm/nea-agent:2.1.0@sha256:99fbea16a2f7d3cb79d837df29b1e2adf46993ef3bf2ca4a85f776bb28ccc2b4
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
ENV NEA_VERSION=2.0.2-strbx-commercial.28 NEA_BUILD_COMMIT=${SOURCE_COMMIT}
USER 10001:10001
