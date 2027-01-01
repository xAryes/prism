# Learnings

- Keep the same markets in every open interest comparison. Adding four recorders made BTC appear to jump 9.3% in an hour. 2027-01-01
- Check the source before adding candle volumes. Some markets borrow another DEX’s candles and would count the same trades twice. 2027-01-01
- Record only named market events. The stream opens with owner settings and can include chat, and Tape uses numeric account IDs as well as wallet addresses. 2027-01-01
- Read current GMX positions by chain and exclude snapshots. Envio serves several networks and historical rows together. 2027-01-01
