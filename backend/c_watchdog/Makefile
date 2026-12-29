CC=gcc
CFLAGS=-O2 -Wall -Wextra

all: lumina_watchdog

lumina_watchdog: watchdog.c
	$(CC) $(CFLAGS) -o lumina_watchdog watchdog.c

clean:
	rm -f lumina_watchdog
