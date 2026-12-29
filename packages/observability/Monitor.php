<?php
declare(strict_types=1);

namespace Wardstack;

/** Opt-in local adapter. The sink must accept a single compact JSON line or return false. */
final class Monitor
{
    private int $accepted = 0;
    private int $dropped = 0;

    public function __construct(
        private readonly int $project,
        private readonly string $environment,
        private readonly string $release,
        private readonly \Closure $sink,
    ) {}

    public function exception(int $operation, \Throwable $error, array $frames = [], ?string $trace = null): bool
    {
        $fault = match (true) {
            $error instanceof \TypeError => 'TypeError',
            $error instanceof \RangeException => 'RangeError',
            $error instanceof \ParseError => 'SyntaxError',
            default => 'Exception',
        };
        if (!array_is_list($frames) || count($frames) > 12) {
            return $this->drop();
        }
        foreach ($frames as $pair) {
            if (!is_array($pair) || !array_is_list($pair) || count($pair) !== 2
                || !is_int($pair[0]) || $pair[0] < 1 || $pair[0] > 65535
                || !is_int($pair[1]) || $pair[1] < 1 || $pair[1] > 10000000) {
                return $this->drop();
            }
        }
        return $this->emit($operation, ['kind' => 'error', 'fault' => $fault, 'frames' => $frames], $trace);
    }

    public function span(int $operation, string $category, int $ms, ?string $trace = null): bool
    {
        if (!in_array($category, ['http', 'db', 'render', 'work'], true) || $ms < 0 || $ms > 86400000) {
            return $this->drop();
        }
        return $this->emit($operation, ['kind' => 'span', 'category' => $category, 'ms' => $ms], $trace);
    }

    public function check(int $operation, string $kind, bool $ok, int $ms): bool
    {
        if (!in_array($kind, ['uptime', 'job'], true) || $ms < 0 || $ms > 86400000) {
            return $this->drop();
        }
        return $this->emit($operation, ['kind' => $kind, 'ok' => $ok, 'ms' => $ms], null);
    }

    public function log(int $operation, string $level, int $code, ?string $trace = null): bool
    {
        if (!in_array($level, ['info', 'warn', 'error'], true) || $code < 1 || $code > 65535) {
            return $this->drop();
        }
        return $this->emit($operation, ['kind' => 'log', 'level' => $level, 'code' => $code], $trace);
    }

    public function deploy(int $operation): bool
    {
        return $this->emit($operation, ['kind' => 'deploy'], null);
    }

    public function counts(): array
    {
        return ['accepted' => $this->accepted, 'dropped' => $this->dropped];
    }

    private function drop(): bool
    {
        $this->dropped++;
        return false;
    }

    private function emit(int $operation, array $signal, ?string $trace): bool
    {
        if ($this->project < 1 || $this->project > 65535 || $operation < 1 || $operation > 65535
            || !in_array($this->environment, ['production', 'staging', 'development'], true)
            || !preg_match('/^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/D', $this->release)
            || ($trace !== null && (!preg_match('/^[a-f0-9]{32}$/D', $trace) || $trace === str_repeat('0', 32)))) {
            return $this->drop();
        }
        $signal += [
            'runtime' => 'php',
            'operation' => $operation,
            'project' => $this->project,
            'release' => $this->release,
            'environment' => $this->environment,
            'at' => (int) (microtime(true) * 1000),
        ];
        if ($trace !== null) {
            $signal['trace'] = $trace;
        }
        try {
            if (($this->sink)(json_encode($signal, JSON_THROW_ON_ERROR) . "\n") === true) {
                $this->accepted++;
                return true;
            }
        } catch (\Throwable) {
            // Local reporting must not interrupt the application.
        }
        return $this->drop();
    }
}
