FROM judge0/judge0:1.13.1

USER root

# Isolate 2.x always uses cgroup timing and removed Judge0 1.13.1's timing flags.
RUN test "$(grep -c -- '--cg-timing' /api/app/jobs/isolate_job.rb)" -eq 3 && \
    sed -i '/--cg-timing/d' /api/app/jobs/isolate_job.rb && \
    ! grep -q -- '--cg-timing' /api/app/jobs/isolate_job.rb

# Judge0 1.13.1 is based on Debian 10, whose package repositories are archived.
RUN sed -i \
        -e 's|http://deb.debian.org/debian|http://archive.debian.org/debian|g' \
        -e 's|http://security.debian.org/debian-security|http://archive.debian.org/debian-security|g' \
        -e '/buster-updates/d' \
        /etc/apt/sources.list && \
    apt-get -o Acquire::Check-Valid-Until=false update && \
    apt-get install -y --no-install-recommends \
        build-essential \
        git \
        libcap-dev \
        libsystemd-dev \
        libseccomp-dev \
        pkg-config \
        ca-certificates && \
    git clone --depth 1 --branch v2.1.2 https://github.com/ioi/isolate.git /tmp/isolate && \
    test "$(git -C /tmp/isolate rev-parse HEAD)" = "b5e87ec10c5c83830b0ab4b9d908437e4c14e426" && \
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
