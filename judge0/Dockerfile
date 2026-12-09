FROM judge0/judge0:1.13.1

USER root

# Build upstream ioi/isolate with native cgroups v2 support
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        git \
        libcap-dev \
        libsystemd-dev \
        pkg-config \
        ca-certificates && \
    git clone --depth 1 https://github.com/ioi/isolate.git /tmp/isolate && \
    make -C /tmp/isolate isolate && \
    make -C /tmp/isolate install && \
    rm -rf /tmp/isolate /var/lib/apt/lists/*

# Ensure isolate is setuid root and uses a dedicated cgroup v2 subtree
RUN chmod 4755 /usr/local/bin/isolate && \
    if [ -f /usr/local/etc/isolate ]; then \
      sed -i 's|^#*cg_root\s*=.*|cg_root = /sys/fs/cgroup/isolate|' /usr/local/etc/isolate; \
      grep -q '^cg_root' /usr/local/etc/isolate || echo 'cg_root = /sys/fs/cgroup/isolate' >> /usr/local/etc/isolate; \
    fi

COPY entrypoint-cgv2.sh /usr/local/bin/entrypoint-cgv2.sh
RUN sed -i 's/\r$//' /usr/local/bin/entrypoint-cgv2.sh && \
    chmod +x /usr/local/bin/entrypoint-cgv2.sh

ENTRYPOINT ["/usr/local/bin/entrypoint-cgv2.sh"]
