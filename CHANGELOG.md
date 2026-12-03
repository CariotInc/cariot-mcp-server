# Changelog

## [2.1.0](https://github.com/CariotInc/cariot-mcp-server/compare/v2.0.0...v2.1.0) (2026-12-03)


### Features

* report has_more when list tools reach the item limit ([1caebf7](https://github.com/CariotInc/cariot-mcp-server/commit/1caebf74c0df0b1d9e061a5d51a8794ea763e72c))


### Bug Fixes

* address minor issues in version reporting, daily report path and auth env ([1bf8dc2](https://github.com/CariotInc/cariot-mcp-server/commit/1bf8dc2f679505739bb4811886bb2c3f84da9f9b))
* aggregate all daily reports in the date range for analyze_alcohol_checks ([09ce2c7](https://github.com/CariotInc/cariot-mcp-server/commit/09ce2c755084b8cecef56dc17343b3e450d016a5))
* **analyze-alcohol-checks:** aggregate all daily reports in the date range ([50d9269](https://github.com/CariotInc/cariot-mcp-server/commit/50d9269f37b8e66512cad0365124e56e430c1f2d))
* **auth-provider:** share in-flight token request among concurrent callers ([a2e78e7](https://github.com/CariotInc/cariot-mcp-server/commit/a2e78e70efd20c83727eb104134fde7f10b4fa2d))
* count only driven reports in check and violation rates for analyze_alcohol_checks ([#17](https://github.com/CariotInc/cariot-mcp-server/issues/17)) ([b203860](https://github.com/CariotInc/cariot-mcp-server/commit/b2038602963cbefccb388904b3fe2e345eb36c8e))
* **env:** reject API key and ID token set at the same time ([01b4090](https://github.com/CariotInc/cariot-mcp-server/commit/01b4090ec1dabb4d17ca1e4fd8fea0a43e7d65eb))
* **get-daily-report:** validate and encode the daily report number ([2ef479a](https://github.com/CariotInc/cariot-mcp-server/commit/2ef479a8796cd7a68801020dc672e91fb3569592))
* **logger:** honor CARIOT_LOG_LEVEL=debug ([57668f1](https://github.com/CariotInc/cariot-mcp-server/commit/57668f1f111dfcafb22532195ecb994003908224))
* report the package version in serverInfo ([3ee7540](https://github.com/CariotInc/cariot-mcp-server/commit/3ee754084b5ba094ef9d27fa9bd039858a693a3f))
