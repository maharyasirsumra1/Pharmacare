<?php
require_once __DIR__ . '/includes/functions.php';
require_login();
$methods=['Cash','Card','Easypaisa','JazzCash'];
$totals=[];
foreach($methods as $m){$st=$pdo->prepare('SELECT COALESCE(SUM(amount),0) t, COUNT(*) c FROM payments WHERE method=?');$st->execute([$m]);$totals[$m]=$st->fetch();}
$recent=$pdo->query('SELECT p.*,s.customer_name FROM payments p LEFT JOIN sales s ON s.id=p.sale_id ORDER BY p.id DESC LIMIT 50')->fetchAll();
$pageTitle='Wallet'; require __DIR__.'/includes/header.php'; ?>
<section class="card-grid"><?php foreach($totals as $m=>$r): ?><div class="card"><?= e($m) ?><strong><?= e(money($r['t'])) ?></strong><small><?= (int)$r['c'] ?> payments</small></div><?php endforeach; ?></section>
<section class="form-card"><h2>Recent payments</h2><table><thead><tr><th>Invoice</th><th>Customer</th><th>Method</th><th>Amount</th><th>Date</th></tr></thead><tbody>
<?php foreach($recent as $r): ?><tr><td>#<?= (int)$r['sale_id'] ?></td><td><?= e($r['customer_name']??'Walk-in') ?></td><td><?= e($r['method']) ?></td><td><?= e(money($r['amount'])) ?></td><td><?= e($r['created_at']??'') ?></td></tr><?php endforeach; ?>
</tbody></table></section>
<?php require __DIR__.'/includes/footer.php'; ?>
