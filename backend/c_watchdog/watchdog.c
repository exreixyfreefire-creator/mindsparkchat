/*
 * Lumina Edu LK v2 — Lightweight C Zero-Downtime Process Watchdog
 * Supervises the FastAPI Python core process and immediately restarts it
 * with exponential backoff protection if an unexpected crash occurs.
 */

#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

static volatile sig_atomic_t keep_running = 1;
static pid_t child_pid = -1;

static void handle_signal(int sig) {
    keep_running = 0;
    if (child_pid > 0) {
        kill(child_pid, sig);
    }
}

int main(int argc, char *argv[]) {
    if (argc < 2) {
        fprintf(stderr, "Usage: %s <command> [args...]\n", argv[0]);
        return 1;
    }

    signal(SIGINT, handle_signal);
    signal(SIGTERM, handle_signal);

    int backoff_sec = 1;

    while (keep_running) {
        child_pid = fork();
        if (child_pid == 0) {
            execvp(argv[1], &argv[1]);
            perror("execvp failed");
            _exit(127);
        } else if (child_pid < 0) {
            perror("fork failed");
            sleep(2);
            continue;
        }

        int status = 0;
        waitpid(child_pid, &status, 0);
        child_pid = -1;

        if (!keep_running) break;

        fprintf(stderr, "[lumina_watchdog] Process exited (status=%d). Restarting in %ds...\n", status, backoff_sec);
        sleep((unsigned int)backoff_sec);
        if (backoff_sec < 10) backoff_sec *= 2;
    }

    return 0;
}
