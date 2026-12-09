#!/usr/bin/env bash
set -euo pipefail

# Initialize cgroups v2 subtree for isolate when running on a cgroups v2 host
if [ -f /sys/fs/cgroup/cgroup.controllers ]; then
  mkdir -p /sys/fs/cgroup/isolate

  # Move current shell/processes out of root cgroup if needed to allow subtree_control writes
  if [ -f /sys/fs/cgroup/cgroup.procs ]; then
    mkdir -p /sys/fs/cgroup/init
    for pid in $(cat /sys/fs/cgroup/cgroup.procs 2>/dev/null || true); do
      echo "$pid" > /sys/fs/cgroup/init/cgroup.procs 2>/dev/null || true
    done
  fi

  # Enable available controllers on root and isolate cgroup
  CONTROLLERS=$(cat /sys/fs/cgroup/cgroup.controllers 2>/dev/null || true)
  ENABLE=""
  for ctrl in cpu cpuset memory pids io; do
    if echo " $CONTROLLERS " | grep -q " $ctrl "; then
      ENABLE="${ENABLE:+$ENABLE }+$ctrl"
    fi
  done

  if [ -n "$ENABLE" ]; then
    echo "$ENABLE" > /sys/fs/cgroup/cgroup.subtree_control 2>/dev/null || true
    echo "$ENABLE" > /sys/fs/cgroup/isolate/cgroup.subtree_control 2>/dev/null || true
  fi
fi

exec "$@"
