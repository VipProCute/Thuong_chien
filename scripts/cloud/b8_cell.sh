# One-line B-8 summary of a beta-risk cell: bash scripts/cloud/b8_cell.sh <dir holding the s* shard dirs>
d=$1; args=""; for s in "$d"/s*; do args="$args --summarize $s"; done
cd "$(dirname "$0")/../.."
npm run -s experiment -w @tc/test-harness -- beta-risk $args 2>/dev/null | python -c "
import json,sys
t=sys.stdin.read(); j=json.loads(t[t.index('{'):])
for r in j['b8']['defense']:
    print('$(basename $d)', r['arm'], 'n=%d/%d'%(r['compliantSeeds'],r['pairedSeeds']), 'cost=%.1fM avoided=%.1fM net=[%.1f, %.1f]M %s'%(r['meanCostVnd']/1e6, r['meanAvoidedLossVnd']/1e6, r['netCI95'][0]/1e6, r['netCI95'][1]/1e6, r['status']))
pw=[p for p in j['b8']['profileWins'][0]['perProfile'] if p['profile']=='PLAYER'][0]
print('   player wins base %d/%d -> defense %d/%d; maxHazardLoss %.2f%%; insolvencyTransitions %s'%(pw['base']['wins'],pw['base']['appearances'],pw['treatment']['wins'],pw['treatment']['appearances'], j['b9'].get('maxSingleHazardLossPctOfWeekOpeningCash',0), j['b9'].get('hazardCoincidentInsolvencyTransitions')))
"
