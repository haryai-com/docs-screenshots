// HaryAI：提交走新加坡或香港节点，火山北京的视频直连下载
function main(config) {
  var want = /新加坡|狮城|singapore|🇸🇬|\bsg\b|香港|hong ?kong|🇭🇰|\bhk\b/i;
  var pricey = /[x×]\s*[2-9]|[2-9](\.\d+)?\s*[x×倍]|倍率[:：]?\s*([2-9]|1\.[5-9])/i;
  var nodes = (config.proxies || []).map(function (p) { return p.name; })
    .filter(function (n) { return want.test(n) && !pricey.test(n); });
  var groups = config["proxy-groups"] || [];
  var target = groups.length ? groups[0].name : "DIRECT";
  if (nodes.length) {
    groups.unshift({ name: "HaryAI", type: "url-test", proxies: nodes,
      url: "https://www.gstatic.com/generate_204", interval: 300 });
    target = "HaryAI";
  }
  config["proxy-groups"] = groups;
  config.rules = [
    "DOMAIN-SUFFIX,tos-ap-southeast-1.volces.com," + target,
    "DOMAIN-SUFFIX,volces.com,DIRECT",
    "DOMAIN-SUFFIX,haryai.com," + target,
  ].concat(config.rules || []);
  return config;
}
