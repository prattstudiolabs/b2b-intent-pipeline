import type { ErpAccount, ErpSku } from '../types/pipeline';

interface ErpCatalogViewProps {
  accounts: ErpAccount[];
  skus: ErpSku[];
  missingSkuCase: { sku: string; description: string } | null;
}

export default function ErpCatalogView({
  accounts,
  skus,
  missingSkuCase,
}: ErpCatalogViewProps) {
  return (
    <div className="space-y-8">
      {/* 5 Mock B2B Accounts */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Mock ERP Accounts (`erp_accounts`)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seeded from data/seed_fixtures.json into local SQLite for account enrichment.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
            {accounts.length} accounts
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 pl-6 pr-3 whitespace-nowrap">Account ID</th>
                <th className="py-3 px-3 whitespace-nowrap">Account Name</th>
                <th className="py-3 px-3 whitespace-nowrap">Pricing Tier</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Tier Discount</th>
                <th className="py-3 px-3 whitespace-nowrap">Assigned Rep</th>
                <th className="py-3 pl-3 pr-6 whitespace-nowrap">Region</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {accounts.map((acct) => (
                <tr key={acct.account_id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 pl-6 pr-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                    {acct.account_id}
                  </td>
                  <td className="py-3 px-3 font-medium text-slate-900">{acct.account_name}</td>
                  <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                    {acct.pricing_tier}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                    {acct.discount_pct.toFixed(1)}%
                  </td>
                  <td className="py-3 px-3">
                    <div className="text-xs font-medium text-slate-900">{acct.assigned_rep}</div>
                    <div className="text-xs font-mono text-slate-500">{acct.rep_email}</div>
                  </td>
                  <td className="py-3 pl-3 pr-6 text-xs text-slate-600 whitespace-nowrap">
                    {acct.region}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 10 Industrial SKUs */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Industrial SKU Inventory (`erp_skus`)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Warehouse stock and list pricing. SKUs at or below reorder threshold flag HIGH urgency tasks.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
            {skus.length} SKUs
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 pl-6 pr-3 whitespace-nowrap">SKU</th>
                <th className="py-3 px-3 whitespace-nowrap">Product Name</th>
                <th className="py-3 px-3 whitespace-nowrap">Category</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">In Stock</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Threshold</th>
                <th className="py-3 px-3 whitespace-nowrap">Inventory State</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Unit Price</th>
                <th className="py-3 pl-3 pr-6 whitespace-nowrap">Warehouse</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {skus.map((item) => {
                const isLowStock = item.stock_quantity <= item.reorder_threshold;
                return (
                  <tr key={item.sku} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 pl-6 pr-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {item.sku}
                    </td>
                    <td className="py-3 px-3 text-slate-900">{item.product_name}</td>
                    <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {item.category}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                        isLowStock ? 'text-red-700 font-semibold' : 'text-slate-900'
                      }`}
                    >
                      {item.stock_quantity}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {item.reorder_threshold}
                    </td>
                    <td
                      className={`py-3 px-3 text-xs font-semibold whitespace-nowrap ${
                        isLowStock ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {isLowStock ? 'Low Stock' : 'In Stock'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                      ${item.unit_price_usd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 pl-3 pr-6 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {item.warehouse_code}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {missingSkuCase && (
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
            <div>
              <span className="font-semibold text-slate-900">Missing SKU Test Fixture: </span>
              <span className="font-mono text-amber-800">{missingSkuCase.sku}</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>{missingSkuCase.description}</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
