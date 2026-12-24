# Member 1B Prediction Examples

These payload examples are **PROVISIONAL** because
`contracts/ml_prediction.schema.json` is not currently published.

The request and response names are not an official shared contract.
Member 2 should replace or approve the shape when the official schema is
available.

The response was generated with the actual public call:

```python
from ml.predict import predict

response = predict(request, mode="mock")
```
