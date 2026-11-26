# AgroNexus

Smart agriculture monitoring prototype using Node-RED, MongoDB, Open-Meteo, and plain HTML/CSS/JavaScript.

Open-Meteo weather and soil values are model-derived estimates, not readings from physical sensors.

## Current scope

- Register or delete farms one at a time by ID, name, and coordinates.
- Select a crop, supported growth stage, and soil type from fixed lists for each farm.
- Fetch model-derived readings for every registered farm hourly.
- Store readings in MongoDB and browse history by farm and date.
- Search and select one farm at a time to view its current readings, history charts, and shallow-moisture trend field-check result.

Deleting a farm also deletes its stored readings after a browser confirmation.

Farm profiles are selected from the dashboard lists, not typed as free-form text. The result highlights crop-stage sensitivity and recent topsoil estimate direction. It is field-check guidance only: it does not calculate irrigation timing or volume, and the selected soil class is not a measured soil test.

## Node-RED flow exports

Import these JSON files in Node-RED:

- agronexus-readings-flow.json — hourly farm lookup, Open-Meteo fetch, formatting, and MongoDB insertion.
- agronexus-dashboard-api-flow.json — dashboard, reading history, and farm registration HTTP endpoints.
- agronexus-dashboard-ui-flow.json — serves the dashboard from /agronexus.

The UI flow serves assets from the project frontend folder. The API and UI flows both need to be deployed. Open http://localhost:1880/agronexus.

Node-RED saves deployed flows in its own user directory. Export flow changes back into this folder to keep the project files synchronized.
