<?php
declare(strict_types=1);

namespace Wardstack;

/** Opt-in local adapter. The sink must accept a single compact JSON line or return false. */
final class Monitor
{
    private int $accepted = 0;
    private int $dropped = 0;
    private int $suppressed = 0;
    private int $sampledOut = 0;
    private bool $disabled = false;
    private int $samplePercent = 100;
    private const KINDS = ['error', 'span', 'log', 'uptime', 'job', 'deploy'];
    private array $kinds = self::KINDS;

    public function __construct(
        private readonly int $project,
        private readonly string $environment,
        private readonly string $release,
        private readonly \Closure $sink,
    ) {}

    /** Compare the approved policy with independent host deployment settings. */
    public static function fromPolicy(array $policy, array $deployment, \Closure $sink): self
    {
        $invalid = new \InvalidArgumentException('Invalid capture policy');
        $fields = ['project', 'service', 'runtime', 'environment', 'release'];
        if (count($deployment) !== count($fields) || count($policy) !== count($fields) + 3) {
            throw $invalid;
        }
        foreach ($fields as $field) {
            if (!isset($deployment[$field]) || $deployment[$field] !== ($policy[$field] ?? null)) {
                throw $invalid;
            }
        }
        $kinds = $policy['kinds'] ?? null;
        $rate = $policy['samplePercent'] ?? null;
        if (($policy['approved'] ?? null) !== true || $policy['runtime'] !== 'php'
            || !is_int($policy['project']) || $policy['project'] < 1 || $policy['project'] > 65535
            || !is_int($policy['service']) || $policy['service'] < 1 || $policy['service'] > 65535
            || !in_array($policy['environment'], ['production', 'staging', 'development'], true)
            || !is_string($policy['release']) || !preg_match('/^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/D', $policy['release'])
            || !is_int($rate) || $rate < 0 || $rate > 100
            || !is_array($kinds) || !array_is_list($kinds) || !$kinds || count($kinds) > count(self::KINDS)) {
            throw $invalid;
        }
        $allowed = [];
        foreach ($kinds as $kind) {
            if (!in_array($kind, self::KINDS, true) || in_array($kind, $allowed, true)) {
                throw $invalid;
            }
            $allowed[] = $kind;
        }
        $app = new self($policy['project'], $policy['environment'], $policy['release'], $sink);
        $app->kinds = $allowed;
        $app->samplePercent = $rate;
        return $app;
    }

    public function revoke(): void
    {
        $this->disabled = true;
    }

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
        return [
            'accepted' => $this->accepted,
            'dropped' => $this->dropped,
            'suppressed' => $this->suppressed,
            'sampledOut' => $this->sampledOut,
            'disabled' => $this->disabled,
        ];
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
        if ($this->disabled || !in_array($signal['kind'], $this->kinds, true)) {
            $this->suppressed++;
            return $this->drop();
        }
        if ($this->samplePercent < 100 && in_array($signal['kind'], ['error', 'span', 'log'], true)) {
            try {
                $keep = $trace === null
                    ? random_int(0, 99) < $this->samplePercent
                    : hexdec(substr($trace, 0, 8)) / 4294967296 * 100 < $this->samplePercent;
            } catch (\Throwable) {
                return $this->drop();
            }
            if (!$keep) {
                $this->sampledOut++;
                return $this->drop();
            }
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
