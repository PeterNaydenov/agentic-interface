# Explaining a delay

Read this when the user reports waiting or asks for timings.

Identify where time passed before suggesting a fix. Count host calls and
separate the first connection, the time before the first action, command
execution and visible feedback. If the app answers in milliseconds after a
long gap, look for repeated discovery, sequential tool calls or a fresh host
process before optimizing the app.

For a response-time trial, choose the expected app request count before
dispatch. A known follow-up should normally take one. Capture timing on the
requested command itself, without a preliminary timing query or a replay.
Record the observed call count with the measured interval. Fewer host requests
reduce model and tool turns but do not guarantee a fixed total delay.

Show the round trip and available nested durations separately. Do not add
overlapping times, such as server work and the API call that contains it.
Initial approval and connection are one-time costs. Do not count them again on
follow-ups. These measurements exclude model latency and screen paint. When
there are several host calls, use their timestamps to report the gap from the
first check to the first action. Label the measured interval and never present
app execution time as the user's total wait.
