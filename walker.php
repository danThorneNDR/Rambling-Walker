<?php include("apphead.php"); ?>
<body onload="initialize()">

<div id="app">

	
 		
 		
 	<div id="map_canvas">

	</div>
	<div id="ipanel">
	
	 <div id="trail_info">
						<table>
						<?php
							if (isset($_SESSION ['user'])){
	
							echo "<th><a href='profile.php'>".$_SESSION['user'] ."</a></th>";
  	
  									}
  							else {
  		
							echo "<th>Not Logged in</th>";  		
  		
  								}
  							if (isset($_SESSION ['trail'])){
							echo	"<th>Trail: $name</th>
									 
									 <th>Park: $park</th>
									 
									 ";
							}
							else{
								echo	"<th>Trail: None selected</th>
									 
									 <th>Park: None selected</th>
									 
									 ";
								}
							?>
							<tr>
										<td>Distance:</td><td>Time</td><td>Speed</td>
							</tr>
							<tr>
										<td id="dist">0.0 miles</td> <td id="timer">0.00</td> <td id="speed">0.0 m/s</td>	
							</tr>						
					  	
						
						</table>
						
						
	 </div>
 				
	</div>

</div>

</body>
</html>