# Reading the test report

Which check failed? Start with the name next to `fail`, then read the lines that follow it.

## Read the first failure

[Run the example](../../guides/reports/#run-report) before comparing results. Here is a sample report with one failure:

```text
pass  create record
fail  read record
      expected "widget", received ""
```

The first line tells you the create check passed. The second names the failing check. The indented line shows both values, including the empty string.

## Compare two runs

Keep the first report. Run the same checks after the fix and compare the value returned by the read operation.
