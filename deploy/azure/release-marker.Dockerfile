FROM scratch

ARG GIT_SHA
LABEL org.opencontainers.image.source="https://github.com/harmilap0606/codebench"
LABEL org.opencontainers.image.revision=$GIT_SHA
